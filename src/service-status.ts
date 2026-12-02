/**
 * Аптайм сервисов спейса: робот, вики, вики-бот, камера.
 *
 * Зачем в роботе, а не отдельным сервисом: у робота уже есть доступы ко всем четырём
 * (`OUTLINE_TOKEN`, `CAMERA_MOTION_AUTH`, та же docker-сеть, что у вики-бота), чат
 * резидентов и миниапп. Отдельный дашборд пришлось бы деплоить и авторизовать заново,
 * а тревоги он всё равно отдавал бы роботу.
 *
 * Пробы снаружи, а не по метрикам внутри: «процесс жив» и «сервис отвечает» - разные
 * утверждения, и резидента интересует второе. Исключение - сам робот: он проверяет
 * себя изнутри (`healthSnapshot`), потому что про собственную смерть рассказать некому.
 *
 * Данные лежат в двух местах, как у журнала присутствия: дневные итоги в стейте
 * (30 дней × 4 сервиса - десятки байт), инциденты - в `status/incidents.ndjson`
 * дозаписью. Сырые пробы (раз в минуту) не хранятся вовсе: за месяц их 170 тысяч, а
 * ответить они могут только на то, на что уже отвечают итоги дня.
 */

import { BotKeyboard, html, type TelegramClient } from '@mtcute/node'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { type CallbackQueryContext, type Dispatcher, PropagationAction } from '@mtcute/dispatcher'
import { servicesTarget, startappAt } from './deeplink.js'
import type { ResidentDirectory } from './residents.js'
import { startHeartbeatInterval, healthSnapshot } from './health.js'
import { presenceLogTz } from './presence-log.js'
import type { Storage } from './storage.js'
import { own, type ServiceDay, type ServiceId, type ServiceIncident, type ServiceState, type ServiceStatusEntry } from './types.js'

const TICK_MS = 60_000
const PROBE_TIMEOUT_MS = 8_000

/**
 * Сколько проверок подряд должны провалиться до тревоги. Три минуты: деплой робота,
 * перезапуск контейнера и одиночный таймаут сети укладываются в две и до чата не
 * доходят. Цена - тревога приходит с задержкой, но ложная тревога дороже.
 */
const FAILS_TO_ALERT = 3
/** Отклик дольше этого - «тормозит»: сервис жив, но миниапп на нём уже некомфортен. */
const SLOW_MS = 2_500

/**
 * Возраст `events.json` камеры, после которого считаем, что цепочка записи встала.
 *
 * camera-view перезаписывает этот файл (`os.replace`) каждый раз, когда разобран
 * очередной клип, то есть раз в пять минут - и ровно поэтому его `Last-Modified`
 * годится как пульс всей цепочки: встал рекордер - новых клипов нет, умер детектор -
 * разбирать их некому, и в обоих случаях файл замирает. Порог - три цикла.
 */
const CAMERA_STALE_MS = 16 * 60_000
/** Выше этого камера ещё не «сбой», но уже не норма: один цикл пропущен. */
const CAMERA_SLOW_MS = 8 * 60_000

/** Сколько дней истории держим в стейте. Ровно то, что показывает полоска в миниаппе. */
export const STATUS_DAYS = 30

/** Тихие часы: тревога уходит без звука, но уходит. Пояс - спейса. */
const QUIET_FROM_HOUR = 23
const QUIET_TO_HOUR = 9

export const SERVICE_IDS: readonly ServiceId[] = ['robot', 'wiki', 'wiki-bot', 'camera']

const CB_ACK = 'status:ack:'

/**
 * Ссылка на бота (https://t.me/<бот>) для кнопки «Сервисы» под тревогой: в группах
 * web_app-кнопки запрещены, поэтому как у доски - t.me-ссылка со `startapp`. null -
 * миниапп не настроен, кнопки нет. Ставится на старте (setStatusBotLink).
 */
let statusBotLink: string | null = null

export const setStatusBotLink = (link: string | null): void => {
    statusBotLink = link
}

export type ServiceStatusConfig = {
    /** Вики: `${outlineUrl}/_health` отвечает без токена. null - сервис не проверяем. */
    wikiUrl: string | null
    /** Вики-бот: его `/healthz` виден только из docker-сети (`http://endpoint-wiki-bot:8080/healthz`). */
    wikiBotUrl: string | null
    /** Лента камеры со слэшем на конце - та же, что у оповещений о движении. */
    cameraFeedUrl: string | null
    /** Готовый заголовок `Basic <base64>` для ленты камеры. */
    cameraAuth: string | null
    /**
     * Куда писать тревоги. null - только собираем историю.
     *
     * Отдельным флагом, а не «есть чат резидентов»: дев-стенд живёт на том же хосте и
     * знает тот же `RESIDENTS_CHAT_ID`, так что без флага каждая тревога приходила бы
     * дважды. Включает её прод (`STATUS_ALERTS=on`), дев оставляет пустым.
     */
    alertChatId: number | null
}

export const parseServiceStatusConfig = (env: {
    outlineUrl: string | undefined
    wikiBotUrl: string | undefined
    cameraUrl: string | undefined
    cameraAuth: string | undefined
    alerts: string | undefined
    residentsChatId: number | null
}): ServiceStatusConfig => {
    const outline = env.outlineUrl?.trim()
    const camera = env.cameraUrl?.trim()
    const auth = env.cameraAuth?.trim()
    const alertsOn = /^(1|on|yes|true)$/i.test(env.alerts?.trim() ?? '')
    return {
        wikiUrl: outline ? `${outline.replace(/\/+$/, '')}/_health` : null,
        wikiBotUrl: env.wikiBotUrl?.trim() || null,
        cameraFeedUrl: camera ? (camera.endsWith('/') ? camera : `${camera}/`) : null,
        cameraAuth: auth && auth.includes(':') ? `Basic ${Buffer.from(auth).toString('base64')}` : null,
        alertChatId: alertsOn ? env.residentsChatId : null,
    }
}

// ---------------------------------------------------------------------------
// Пробы
// ---------------------------------------------------------------------------

export type ProbeResult = {
    state: ServiceState
    latencyMs: number | null
    /** Сырая ошибка запроса. Только для лога контейнера, в чат и миниапп не уходит. */
    error?: unknown
    /** Человекочитаемая причина. Уходит и в чат, и в миниапп, поэтому без стектрейсов. */
    note: string | null
    /** Доп. показатель для экрана сервиса («отклик 142 мс», «клип 2 мин назад»). */
    metric: string | null
}

/**
 * Причина сбоя для чата и миниаппа: только из известного словаря, сырой текст ошибки
 * наружу не идёт. В нём бывают адрес пробы с логином и паролем (undici цитирует URL
 * целиком) и внутренние имена хостов, а тревогу читает весь чат резидентов. Сырая
 * ошибка едет в `ProbeResult.error` и пишется в лог контейнера при открытии сбоя.
 */
const errText = (err: unknown): string => {
    if (!(err instanceof Error)) return 'не отвечает'
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return `не ответил за ${PROBE_TIMEOUT_MS / 1000} с`
    const code = (err.cause as { code?: unknown } | undefined)?.code
    switch (code) {
        case 'ECONNREFUSED':
            return 'соединение отклонено'
        case 'ENOTFOUND':
        case 'EAI_AGAIN':
            return 'адрес не находится'
        case 'ECONNRESET':
        case 'UND_ERR_SOCKET':
            return 'соединение оборвалось'
        case 'CERT_HAS_EXPIRED':
        case 'DEPTH_ZERO_SELF_SIGNED_CERT':
        case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
        case 'ERR_TLS_CERT_ALTNAME_INVALID':
            return 'сертификат не принят'
        default:
            return 'не отвечает'
    }
}

/** Пауза в человеческом виде: «2 мин», «13 мин», «3 ч 40 мин». */
export const humanAge = (ms: number): string => {
    const min = Math.max(0, Math.round(ms / 60_000))
    if (min < 60) return `${min} мин`
    const h = Math.floor(min / 60)
    const rest = min % 60
    return rest === 0 ? `${h} ч` : `${h} ч ${rest} мин`
}

const httpProbe = async (url: string, headers: Record<string, string> = {}, method = 'GET'): Promise<ProbeResult> => {
    const started = Date.now()
    try {
        const res = await fetch(url, { method, headers, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
        const latencyMs = Date.now() - started
        if (!res.ok) {
            return { state: 'down', latencyMs, note: `HTTP ${res.status}`, metric: null }
        }
        return {
            state: latencyMs > SLOW_MS ? 'slow' : 'up',
            latencyMs,
            note: latencyMs > SLOW_MS ? `отклик ${latencyMs} мс` : null,
            metric: `отклик ${latencyMs} мс`,
        }
    } catch (err) {
        return { state: 'down', latencyMs: null, note: errText(err), metric: null, error: err }
    }
}

/** Робот смотрит на себя изнутри: снаружи его «молчание» рассказать было бы некому. */
const probeRobot = (storage: Storage): ProbeResult => {
    const health = healthSnapshot()
    const write = storage.writeHealth()
    if (write.lastError !== null) {
        // Текст ошибки fs несёт путь к стейту на сервере: в чат только вердикт, сама ошибка
        // уже в логе у Storage.
        return { state: 'down', latencyMs: null, note: 'стейт не пишется на диск', metric: null }
    }
    const broken = health.components.filter((c) => !c.healthy)
    if (broken.length > 0) {
        // Отвалившийся поллер - это не «бот лёг»: команды и миниапп работают, а вот
        // авто-отметки или взносы уже нет. Это ровно «тормозит»: деградация, не смерть.
        const names = broken.map((c) => c.name).join(', ')
        return { state: 'slow', latencyMs: null, note: `не отвечает: ${names}`, metric: `без рестарта ${humanAge(health.uptimeMs)}` }
    }
    return { state: 'up', latencyMs: null, note: null, metric: `без рестарта ${humanAge(health.uptimeMs)}` }
}

/**
 * Камера: доступность ленты плюс свежесть `events.json`.
 *
 * HEAD, а не GET: нужен только `Last-Modified`, а сама лента - это весь список событий
 * за сутки. Заголовка нет (прокси его срезал) - остаётся честная проверка «лента
 * отвечает», о чём и говорим в метрике.
 */
const probeCamera = async (feedUrl: string, auth: string | null, now: number): Promise<ProbeResult> => {
    const headers: Record<string, string> = auth ? { Authorization: auth } : {}
    const started = Date.now()
    try {
        const res = await fetch(`${feedUrl}events.json`, {
            method: 'HEAD',
            headers,
            signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        })
        const latencyMs = Date.now() - started
        if (!res.ok) return { state: 'down', latencyMs, note: `HTTP ${res.status}`, metric: null }
        const lastModified = res.headers.get('last-modified')
        const stamp = lastModified ? Date.parse(lastModified) : NaN
        if (!Number.isFinite(stamp)) {
            return { state: 'up', latencyMs, note: null, metric: `отклик ${latencyMs} мс` }
        }
        const age = Math.max(0, now - stamp)
        const metric = `клип ${humanAge(age)} назад`
        if (age > CAMERA_STALE_MS) {
            return { state: 'down', latencyMs, note: `запись стоит: нового клипа нет ${humanAge(age)}`, metric }
        }
        if (age > CAMERA_SLOW_MS) {
            return { state: 'slow', latencyMs, note: `клипы отстают на ${humanAge(age)}`, metric }
        }
        return { state: 'up', latencyMs, note: null, metric }
    } catch (err) {
        return { state: 'down', latencyMs: null, note: errText(err), metric: null, error: err }
    }
}

export const probeService = async (
    id: ServiceId,
    config: ServiceStatusConfig,
    storage: Storage,
    now: number,
): Promise<ProbeResult | null> => {
    switch (id) {
        case 'robot':
            return probeRobot(storage)
        case 'wiki':
            return config.wikiUrl === null ? null : await httpProbe(config.wikiUrl)
        case 'wiki-bot':
            return config.wikiBotUrl === null ? null : await httpProbe(config.wikiBotUrl)
        case 'camera':
            return config.cameraFeedUrl === null ? null : await probeCamera(config.cameraFeedUrl, config.cameraAuth, now)
    }
}

// ---------------------------------------------------------------------------
// Журнал инцидентов
// ---------------------------------------------------------------------------

const incidentsFile = (storage: Storage): string => path.join(path.dirname(storage.path()), 'status', 'incidents.ndjson')

/** Дозапись, как в журнале присутствия: обрыв питания испортит максимум последнюю строку. */
const appendIncident = async (storage: Storage, incident: ServiceIncident): Promise<void> => {
    const file = incidentsFile(storage)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.appendFile(file, `${JSON.stringify(incident)}\n`, 'utf8')
}

export const readIncidents = async (storage: Storage, limit = 40): Promise<ServiceIncident[]> => {
    let raw: string
    try {
        raw = await fs.readFile(incidentsFile(storage), 'utf8')
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            console.warn('[status] журнал инцидентов не читается:', err)
        }
        return []
    }
    const out: ServiceIncident[] = []
    for (const line of raw.split('\n')) {
        if (!line.trim()) continue
        try {
            const parsed = JSON.parse(line) as ServiceIncident
            if (parsed && typeof parsed.since === 'string' && typeof parsed.service === 'string') out.push(parsed)
        } catch {
            // Оборванная последняя строка - норма для append-only файла.
        }
    }
    // Свежие сверху: журнал растёт в конец, а показываем мы последние.
    return out.reverse().slice(0, limit)
}

// ---------------------------------------------------------------------------
// Итоги дня
// ---------------------------------------------------------------------------

const dayKeyOf = (ms: number): string => new Date(ms + presenceLogTz() * 60_000).toISOString().slice(0, 10)

const hourOf = (ms: number): number => new Date(ms + presenceLogTz() * 60_000).getUTCHours()

const emptyDay = (): ServiceDay => ({ checks: 0, down: 0, slow: 0 })

/** Ключи старше окна. Отдельной функцией: её же зовёт чтение, чтобы не отдать лишнее. */
const staleDayKeys = (days: Record<string, Record<string, ServiceDay>>, today: string): string[] => {
    const limit = new Date(`${today}T12:00:00Z`)
    limit.setUTCDate(limit.getUTCDate() - (STATUS_DAYS - 1))
    const oldest = limit.toISOString().slice(0, 10)
    return Object.keys(days).filter((k) => k < oldest)
}

// ---------------------------------------------------------------------------
// Тревоги
// ---------------------------------------------------------------------------

const SERVICE_TITLES: Record<ServiceId, string> = {
    robot: 'Робот',
    wiki: 'Вики',
    'wiki-bot': 'Вики-бот',
    camera: 'Камера',
}

export const serviceTitle = (id: ServiceId): string => SERVICE_TITLES[id]

/** Заголовок тревоги: что именно сломалось, словами, а не «service down». */
const alertHeadline = (id: ServiceId, state: ServiceState): string => {
    if (state === 'slow') {
        return id === 'camera' ? 'Камера отстаёт' : `${SERVICE_TITLES[id]} тормозит`
    }
    switch (id) {
        case 'camera':
            return 'Камера не пишет'
        case 'wiki':
            return 'Вики не отвечает'
        case 'wiki-bot':
            return 'Вики-бот не отвечает'
        case 'robot':
            return 'Робот деградировал'
    }
}

/** Чем сбой мешает жить. Без этого тревога - просто красный кружок. */
const alertConsequence = (id: ServiceId): string | null => {
    switch (id) {
        case 'camera':
            return 'Пока запись стоит, о движении в спейсе робот не узнает.'
        case 'wiki-bot':
            return 'Правки вики в канал не попадут.'
        case 'wiki':
            return null
        case 'robot':
            return null
    }
}

const clock = (ms: number): string => new Date(ms + presenceLogTz() * 60_000).toISOString().slice(11, 16)

/** Под тревогой: «Разбираюсь» и, если миниапп есть, «Сервисы» на экран самого сервиса. */
const alertMarkup = (id: ServiceId, incidentId: string, acked: boolean) => {
    const row: ReturnType<typeof BotKeyboard.callback | typeof BotKeyboard.url>[] = acked
        ? []
        : [BotKeyboard.callback('🔧 Разбираюсь', `${CB_ACK}${incidentId}`)]
    if (statusBotLink) row.push(BotKeyboard.url('Сервисы ↗', startappAt(statusBotLink, servicesTarget(id))))
    return BotKeyboard.inline(row.length ? [row] : [])
}

const alertText = (id: ServiceId, incident: ServiceIncident, probeNote: string | null): string => {
    const lines = [
        `🔴 <b>${alertHeadline(id, incident.kind)}</b> с ${clock(Date.parse(incident.since))}.`,
    ]
    // Причина приходит из ответа чужого сервиса, а имя - из профиля Telegram: и то, и
    // другое может содержать '<', и без escape тревога уйдёт в чат битой разметкой.
    const why = probeNote ?? incident.note
    if (why) lines.push(html.escape(why.charAt(0).toUpperCase() + why.slice(1)) + '.')
    const consequence = alertConsequence(id)
    if (consequence) lines.push(consequence)
    if (incident.ackBy) lines.push('', `Разбирается ${html.escape(incident.ackBy.name)}.`)
    return lines.join('<br>')
}

const recoveryText = (id: ServiceId, incident: ServiceIncident, downMs: number): string => {
    const verb = incident.kind === 'slow' ? 'тормозил' : 'лежал'
    const title = SERVICE_TITLES[id]
    const from = clock(Date.parse(incident.since))
    const to = clock(Date.parse(incident.until ?? new Date().toISOString()))
    return `🟢 <b>${title} снова работает.</b> ${verb.charAt(0).toUpperCase() + verb.slice(1)} ${humanAge(downMs)}, с ${from} до ${to}.`
}

// ---------------------------------------------------------------------------
// Тик
// ---------------------------------------------------------------------------

type Deps = {
    client: TelegramClient
    storage: Storage
    residents: ResidentDirectory
    config: ServiceStatusConfig
    /** Ссылка на миниапп для кнопки «Сервисы» под тревогой. null - кнопки нет. */
    webappUrl: string | null
}

const sendAlert = async (deps: Deps, id: ServiceId, incident: ServiceIncident, note: string | null, now: number): Promise<{ messageId: number } | null> => {
    const chatId = deps.config.alertChatId
    if (chatId === null) return null
    const quietHour = hourOf(now)
    const silent = quietHour >= QUIET_FROM_HOUR || quietHour < QUIET_TO_HOUR
    try {
        const sent = await deps.client.sendText(chatId, html(alertText(id, incident, note)), {
            disableWebPreview: true,
            silent,
            replyMarkup: alertMarkup(id, incident.id, false),
        })
        return { messageId: sent.id }
    } catch (err) {
        console.error(`[status] не смог отправить тревогу по ${id}:`, err)
        return null
    }
}

const sendRecovery = async (deps: Deps, id: ServiceId, incident: ServiceIncident, downMs: number): Promise<void> => {
    const chatId = incident.chatId ?? deps.config.alertChatId
    if (chatId === null || incident.messageId === null) return
    try {
        await deps.client.sendText(chatId, html(recoveryText(id, incident, downMs)), {
            disableWebPreview: true,
            silent: true,
            // Ответом на саму тревогу: в чате резидентов между ними успевает набежать
            // обсуждение, и «снова работает» без цитаты читается как про другое.
            replyTo: incident.messageId,
        })
    } catch (err) {
        console.error(`[status] не смог отправить восстановление по ${id}:`, err)
    }
    // Кнопку «Разбираюсь» снимаем: инцидент закрыт, нажимать нечего.
    try {
        await deps.client.editMessage({ chatId, message: incident.messageId, replyMarkup: BotKeyboard.inline([]) })
    } catch {
        // Сообщение могли удалить - не повод шуметь.
    }
}

/** Один проход по всем сервисам. Отдельно от интервала, чтобы дёргать из /status и тестов. */
export const serviceStatusTick = async (deps: Deps, now: number = Date.now()): Promise<void> => {
    const { storage, config } = deps
    const today = dayKeyOf(now)

    for (const id of SERVICE_IDS) {
        const probe = await probeService(id, config, storage, now)
        if (probe === null) continue

        const before = own(storage.get().serviceStatus.services, id) ?? null
        const bad = probe.state !== 'up'
        const streak = before && before.state === probe.state ? before.streak + 1 : 1

        // Инцидент открываем не на первом провале: деплой и одиночный таймаут сети
        // укладываются в два тика. Замедление - тоже инцидент, но только вниз от «up».
        const shouldOpen = bad && before?.incident == null && streak >= FAILS_TO_ALERT
        const shouldClose = !bad && before?.incident != null

        let incident: ServiceIncident | null = before?.incident ?? null

        if (shouldOpen) {
            incident = {
                id: randomUUID(),
                service: id,
                kind: probe.state === 'slow' ? 'slow' : 'down',
                // Отсчёт от первого провала, а не от третьего: лежал он уже три минуты.
                since: new Date(now - (streak - 1) * TICK_MS).toISOString(),
                until: null,
                note: probe.note,
                chatId: config.alertChatId,
                messageId: null,
                ackBy: null,
            }
            const sent = await sendAlert(deps, id, incident, probe.note, now)
            incident = { ...incident, messageId: sent?.messageId ?? null }
            console.warn(`[status] ${id}: ${probe.state} - ${probe.note ?? 'без подробностей'}`, ...(probe.error === undefined ? [] : [probe.error]))
        }

        if (shouldClose && incident) {
            const closed: ServiceIncident = { ...incident, until: new Date(now).toISOString() }
            const downMs = Math.max(TICK_MS, Date.parse(closed.until!) - Date.parse(closed.since))
            await sendRecovery(deps, id, closed, downMs)
            await appendIncident(storage, closed)
            console.log(`[status] ${id}: восстановился, лежал ${humanAge(downMs)}`)
            incident = null
        }

        await storage.update((s) => {
            const entry: ServiceStatusEntry = {
                state: probe.state,
                streak,
                at: new Date(now).toISOString(),
                latencyMs: probe.latencyMs,
                note: probe.note,
                metric: probe.metric,
                incident,
            }
            s.serviceStatus.services[id] = entry

            const day = (s.serviceStatus.days[today] ??= {})
            const roll = (day[id] ??= emptyDay())
            roll.checks += 1
            if (probe.state === 'down') roll.down += 1
            if (probe.state === 'slow') roll.slow += 1

            for (const key of staleDayKeys(s.serviceStatus.days, today)) delete s.serviceStatus.days[key]
        })
    }
}

export const startServiceStatus = (deps: Deps): { stop: () => void } => {
    let inFlight: Promise<void> | undefined
    return startHeartbeatInterval('status', TICK_MS, () => {
        // Пробы четырёх сервисов с таймаутом 8 с теоретически не влезают в минуту:
        // предыдущий проход не дублируем, как в оповещениях о движении.
        inFlight ??= serviceStatusTick(deps).finally(() => {
            inFlight = undefined
        })
        return inFlight
    }, '[status]')
}

/**
 * Кнопка «Разбираюсь» под тревогой.
 *
 * Нужна не для учёта, а чтобы остальные резиденты не побежали чинить то же самое:
 * имя дописывается в саму тревогу, кнопка исчезает.
 */
export const registerServiceStatusHandlers = (dp: Dispatcher, deps: Deps): void => {
    dp.onCallbackQuery(async (ctx: CallbackQueryContext) => {
        const data = ctx.dataStr
        if (!data?.startsWith(CB_ACK)) return PropagationAction.Continue
        const incidentId = data.slice(CB_ACK.length)

        const current = SERVICE_IDS
            .map((id) => ({ id, entry: own(deps.storage.get().serviceStatus.services, id) ?? null }))
            .find((x) => x.entry?.incident?.id === incidentId)
        const incident = current?.entry?.incident ?? null

        if (!current || !incident) {
            await ctx.answer({ text: 'Этот сбой уже закрыт.', alert: true })
            await ctx.editMessage({ replyMarkup: BotKeyboard.inline([]) }).catch(() => {})
            return
        }
        // Отметка снимает кнопку у всех и видна в миниаппе, поэтому её ставит только
        // резидент - как «я приду» на доске хостинга.
        if (!(await deps.residents.isResident(ctx.user.id))) {
            await ctx.answer({ text: 'Отметиться может только резидент.', alert: true })
            return
        }
        if (incident.ackBy) {
            // Всплывашка - plain text, экранировать нечего.
            await ctx.answer({ text: `Уже разбирается ${incident.ackBy.name}.`, alert: true })
            return
        }

        const name = ctx.user.username ? `@${ctx.user.username}` : ctx.user.displayName
        const ackBy = { userId: ctx.user.id, name }
        await deps.storage.update((s) => {
            const entry = own(s.serviceStatus.services, current.id)
            if (entry?.incident?.id === incidentId) entry.incident.ackBy = ackBy
        })
        const updated: ServiceIncident = { ...incident, ackBy }
        await ctx.editMessage({
            text: html(alertText(current.id, updated, current.entry?.note ?? null)),
            replyMarkup: alertMarkup(current.id, incidentId, true),
        }).catch((err) => console.warn('[status] не удалось переписать тревогу:', err))
        await ctx.answer({ text: 'Отметили: разбираетесь вы' })
    })
}

// ---------------------------------------------------------------------------
// Витрина для миниаппа
// ---------------------------------------------------------------------------

export type ServiceDayView = {
    dateKey: string
    /** null - в этот день проб не было (сервис не настроен или робот лежал). */
    uptime: number | null
    downMinutes: number
    slowMinutes: number
}

export type ServiceView = {
    id: ServiceId
    state: ServiceState | 'unknown'
    /** Доля удачных проб за 30 дней, 0..1. null - проб не было. */
    uptime: number | null
    note: string | null
    metric: string | null
    checkedAt: string | null
    /** Идущий сбой: начало `HH:MM` в поясе спейса и сколько уже минут. */
    incident: { clock: string; minutes: number; kind: 'slow' | 'down'; ackBy: string | null } | null
    days: ServiceDayView[]
}

/** Инцидент для миниаппа: время уже нарезано в поясе спейса (клиент форматит в своём). */
export type ServiceIncidentView = {
    id: string
    service: ServiceId
    kind: 'slow' | 'down'
    /** День начала, `YYYY-MM-DD` в поясе спейса: клиент сам подпишет «сегодня/вчера». */
    dayKey: string
    /** Начало и конец сбоя `HH:MM` в поясе спейса. `clockEnd` null - сбой идёт. */
    clock: string
    clockEnd: string | null
    note: string | null
    ackBy: string | null
    ongoing: boolean
    minutes: number
}

export type StatusOverview = {
    /** Сегодня в поясе спейса: клиент подписывает им «сегодня/вчера» у сбоев. */
    todayKey: string
    services: ServiceView[]
    incidents: ServiceIncidentView[]
    alertsOn: boolean
}

/** Минуты по числу проб: проба раз в минуту, так что счёт и есть длительность. */
const probesToMinutes = (n: number): number => Math.round((n * TICK_MS) / 60_000)

export const buildStatusOverview = async (storage: Storage, config: ServiceStatusConfig, now = Date.now()): Promise<StatusOverview> => {
    const state = storage.get().serviceStatus
    const today = dayKeyOf(now)
    const keys: string[] = []
    for (let i = STATUS_DAYS - 1; i >= 0; i--) {
        const d = new Date(`${today}T12:00:00Z`)
        d.setUTCDate(d.getUTCDate() - i)
        keys.push(d.toISOString().slice(0, 10))
    }

    const configured = (id: ServiceId): boolean =>
        id === 'robot' ? true
            : id === 'wiki' ? config.wikiUrl !== null
                : id === 'wiki-bot' ? config.wikiBotUrl !== null
                    : config.cameraFeedUrl !== null

    const services: ServiceView[] = SERVICE_IDS.filter(configured).map((id) => {
        const entry = own(state.services, id) ?? null
        let checks = 0
        let bad = 0
        const days = keys.map((dateKey): ServiceDayView => {
            const day = own(state.days, dateKey)
            const roll = day ? own(day, id) ?? null : null
            if (!roll || roll.checks === 0) return { dateKey, uptime: null, downMinutes: 0, slowMinutes: 0 }
            checks += roll.checks
            // «Тормозил» в аптайм не идёт: сервис отвечал, резидент своё получил.
            bad += roll.down
            return {
                dateKey,
                uptime: 1 - roll.down / roll.checks,
                downMinutes: probesToMinutes(roll.down),
                slowMinutes: probesToMinutes(roll.slow),
            }
        })
        const incident = entry?.incident ?? null
        return {
            id,
            state: entry?.state ?? 'unknown',
            uptime: checks === 0 ? null : 1 - bad / checks,
            note: entry?.note ?? null,
            metric: entry?.metric ?? null,
            checkedAt: entry?.at ?? null,
            incident: incident
                ? {
                    clock: clock(Date.parse(incident.since)),
                    minutes: Math.max(1, Math.round((now - Date.parse(incident.since)) / 60_000)),
                    kind: incident.kind,
                    ackBy: incident.ackBy?.name ?? null,
                }
                : null,
            days,
        }
    })

    const open = services
        .map((s) => own(state.services, s.id)?.incident ?? null)
        .filter((i): i is ServiceIncident => i !== null)
    const closed = await readIncidents(storage, 20)
    const cutoff = Date.parse(`${keys[0]}T00:00:00Z`) - presenceLogTz() * 60_000
    const incidents = [...open, ...closed]
        .filter((i) => Date.parse(i.since) >= cutoff)
        .map((i): ServiceIncidentView => {
            const since = Date.parse(i.since)
            const until = i.until ? Date.parse(i.until) : null
            return {
                id: i.id,
                service: i.service,
                kind: i.kind,
                dayKey: dayKeyOf(since),
                clock: clock(since),
                clockEnd: until === null ? null : clock(until),
                note: i.note,
                ackBy: i.ackBy?.name ?? null,
                ongoing: until === null,
                minutes: Math.max(1, Math.round(((until ?? now) - since) / 60_000)),
            }
        })

    return { todayKey: today, services, incidents, alertsOn: config.alertChatId !== null }
}
