import 'dotenv/config'
import { stat } from 'node:fs/promises'
import { BotCommands, TelegramClient, type ParsedUpdate } from '@mtcute/node'
import { Dispatcher, filters } from '@mtcute/dispatcher'
import { healthSnapshot } from './health.js'
import { rateLimitStats } from './ratelimit.js'
import { parseAllowedChats, registerHandlers } from './handlers.js'
import { parseChatId, registerForwarder } from './forwarder.js'
import { registerLiveChatGuard } from './livechat.js'
import { registerEventIntake } from './event-intake.js'
import { registerMenuHandlers } from './menu.js'
import { registerOnboardingHandlers, startOnboardingSeeder } from './onboarding.js'
import { createIssuesInvite, registerIssuesHandlers } from './issues.js'
import { rememberIssuesUser } from './issues-access.js'
import { startIssuesReconciler } from './issues-sync.js'
import {
    normalizePrinterUrl,
    parsePrinterAuth,
    registerPrinterHandlers,
    setPrinterTimezone,
    startPrinterCompletionWatcher,
} from './printer.js'
import { KeeneticClient, parseKeeneticConfig } from './keenetic.js'
import { LockClient, parseLockConfig } from './lock.js'
import { parseCameraMotionConfig, startCameraMotionAlerts } from './camera-motion.js'
import { parseServiceStatusConfig, registerServiceStatusHandlers, setStatusBotLink, startServiceStatus } from './service-status.js'
import { createTelegramResidentDirectory } from './residents.js'
import {
    dropMacPresence,
    registerPresenceHandlers,
    setHostingMiniappLink,
    setHostingReminder,
    setPresenceChangeHook,
    startMacPresencePoller,
    startPresenceScheduler,
} from './presence.js'
import { setHostingBoardLink, startHostingBoardScheduler, syncHostingBoard } from './hosting-board.js'
import { registerInlineHandlers, setInlineMiniappLink } from './inline.js'
import { setEventAnnounceLink } from './events.js'
import { registerHostingInviteHandlers } from './hosting-invite.js'
import { registerHostingTransferHandlers } from './hosting-transfer.js'
import { registerVisitReminderHandlers, startVisitReminderScheduler } from './visit-reminder.js'
import { startAttendAlertScheduler } from './attend-alerts.js'
import { registerBackupHandlers, startBackupScheduler } from './backup.js'
import { registerDuesHandlers, setDuesMiniappUrl, startDuesScheduler } from './dues.js'
import { startDailyFundraiserPoster, startMonthlyScheduler } from './scheduler.js'
import { Storage } from './storage.js'
import { drainAudit, initAuditLog } from './audit.js'
import { flushUndo } from './undo.js'
import { drainErrorLog, initErrorLog, readRecentErrors } from './error-log.js'
import { installErrorReporting } from './errors.js'
import { ensureVisitsSince, parseHostingTzOffset } from './hosting.js'
import { setPresenceLogTz } from './presence-log.js'
import { parseWebappConfig, startWebappServer } from './webapp.js'
import { buildAdminTargets } from './resident-admin.js'
import { AuthentikClient, parseAuthentikConfig } from './authentik.js'
import { OutlineClient, parseOutlineConfig, wikiBaseUrl } from './outline.js'
import { registerResidentAccessHandlers, startAccessReconciler } from './resident-access.js'
import { rememberTelegramLanguage, tr, userLocale, withLocale } from './i18n.js'
import { insideCommand, privateCommands } from './bot-language-commands.js'

class LocalizedDispatcher extends Dispatcher {
    constructor(client: TelegramClient, private readonly store: Storage) {
        super(client)
    }

    override async dispatchUpdateNow(update: ParsedUpdate): Promise<boolean> {
        let user
        switch (update.name) {
            case 'new_message':
                if (update.data.chat.type === 'user' && update.data.sender?.type === 'user') {
                    user = update.data.sender
                }
                break
            case 'callback_query':
                if (update.data.chat.type === 'user') user = update.data.user
                break
            case 'inline_query':
                user = update.data.user
                break
        }
        if (!user || user.isBot) return withLocale('ru', () => super.dispatchUpdateNow(update))
        rememberTelegramLanguage(this.store, user.id, user.language)
        return withLocale(userLocale(this.store, user.id, user.language), () => super.dispatchUpdateNow(update))
    }
}

const required = (name: string): string => {
    const v = process.env[name]
    if (!v) {
        console.error(`Не задана переменная окружения ${name}. См. .env.example.`)
        process.exit(1)
    }
    return v
}

/**
 * Гасит TimeoutNegativeWarning, оставляя остальные warning'и как есть.
 *
 * Ловится после сна машины: таймер во сне не тикает, на пробуждении дедлайн уже
 * в прошлом, и `deadline - now` уходит в минус (приходит из сетевого слоя mtcute —
 * у нас все задержки константные). Node зажимает такую задержку до 1 мс, так что
 * это косметика: на всегда включённом сервере не встречается.
 *
 * Штатный вывод варнингов — это листенер Node по умолчанию, поэтому его снимаем
 * и печатаем сами, пропуская только этот тип.
 */
const silenceNegativeTimeoutWarnings = (): void => {
    process.removeAllListeners('warning')
    process.on('warning', (w) => {
        if (w.name === 'TimeoutNegativeWarning') return
        console.warn(w.stack ?? `${w.name}: ${w.message}`)
    })
}

const main = async () => {
    silenceNegativeTimeoutWarnings()
    const apiId = Number(required('API_ID'))
    const apiHash = required('API_HASH')
    const botToken = required('BOT_TOKEN')
    const allowedChats = parseAllowedChats(process.env.ALLOWED_CHATS)
    const dataFile = process.env.DATA_FILE ?? './data.json'
    const forwardFrom = parseChatId(process.env.FORWARD_FROM_CHAT)
    const forwardTo = parseChatId(process.env.FORWARD_TO_CHAT)
    const liveChatId = parseChatId(process.env.LIVE_CHAT_ID)
    // Канал анонсов: пересланный оттуда пост бот предлагает превратить в ивент.
    const announceChannelId = parseChatId(process.env.ANNOUNCE_CHANNEL_ID)
    const issuesChannelId = parseChatId(process.env.ISSUES_CHANNEL_ID)
    // Цели выдачи прав резиденту (dev-меню миниаппа): «чат» (супергруппа) + канал анонсов
    // + лайв-канал. LIVE_CHANNEL_ID — отдельная сущность, не путать с LIVE_CHAT_ID-гардом.
    const mainChatId = parseChatId(process.env.MAIN_CHAT_ID)
    const liveChannelId = parseChatId(process.env.LIVE_CHANNEL_ID)
    const adminTargets = buildAdminTargets({ mainChatId, announceChannelId, liveChannelId })
    // Чат резидентов: его участники и есть резиденты. Не задан — откат на прежнее
    // правило «админ любого allowlist-чата», иначе забытая переменная выключила бы полбота.
    const residentsChatId = parseChatId(process.env.RESIDENTS_CHAT_ID)
    if (issuesChannelId !== null && (issuesChannelId === residentsChatId || (residentsChatId === null && allowedChats.has(issuesChannelId)))) {
        throw new Error('ISSUES_CHANNEL_ID совпадает с чатом, который определяет резидентство')
    }
    // Аккаунты резидентов в Authentik: заводятся на вступлении в чат резидентов и
    // выключаются на выходе. Без URL и токена бот снимает на выходе только права в чатах.
    const authentikConfig = parseAuthentikConfig({
        url: process.env.AUTHENTIK_URL,
        token: process.env.AUTHENTIK_TOKEN,
        group: process.env.AUTHENTIK_GROUP,
        emailDomain: process.env.AUTHENTIK_EMAIL_DOMAIN,
    })
    const authentik = authentikConfig ? new AuthentikClient(authentikConfig) : null
    // Вики: выключенный аккаунт Authentik она замечает только через час после входа и
    // на перезагрузке, поэтому вышедшего бот отключает в ней сам.
    const outlineConfig = parseOutlineConfig({ url: process.env.OUTLINE_URL, token: process.env.OUTLINE_TOKEN })
    const outline = outlineConfig ? new OutlineClient(outlineConfig) : null
    const printerUrl = normalizePrinterUrl(process.env.PRINTER_URL)
    const lockConfig = parseLockConfig({
        url: process.env.HASS_URL,
        token: process.env.HASS_TOKEN,
        entity: process.env.HASS_LOCK_ENTITY,
    })
    const lock = lockConfig !== null ? new LockClient(lockConfig) : null
    if (lockConfig !== null) console.log(`[lock] ${lockConfig.entityId} через ${lockConfig.baseUrl}`)
    const printerAuth = parsePrinterAuth(process.env.PRINTER_AUTH)
    const keeneticConfig = parseKeeneticConfig({
        url: process.env.KEENETIC_URL,
        login: process.env.KEENETIC_LOGIN,
        password: process.env.KEENETIC_PASSWORD,
        rciPath: process.env.KEENETIC_RCI_PATH,
    })
    // userId дев-аккаунтов (через запятую): отладочные команды, отчёты об ошибках
    // в личку и дев-меню миниаппа (переключатель перспективы + сид фейковых заявок).
    const devUserIds = parseAllowedChats(process.env.DEV_USER_IDS)
    // Миниапп хостинга: без WEBAPP_URL вся подсистема выключена.
    const webappConfig = parseWebappConfig({
        url: process.env.WEBAPP_URL,
        port: process.env.WEBAPP_PORT,
        host: process.env.WEBAPP_HOST,
    })
    const hostingTzOffset = parseHostingTzOffset(process.env.HOSTING_TZ_OFFSET_MINUTES)
    // Журнал присутствия нарезает сутки по поясу спейса — как и хостинг. Ставим до
    // логина: снятие отметки может случиться на первой же минуте работы.
    setPresenceLogTz(hostingTzOffset)
    // Журнал действий — рядом со стейтом, то есть в примонтированном томе. Включаем до
    // логина: первое же действие может случиться на первой минуте работы.
    initAuditLog(dataFile, hostingTzOffset)
    // Журнал ошибок - тоже рядом со стейтом. Копит всё, что ловит errors.ts; в личку
    // оттуда идёт только критичное, читается накопленное командой /errors.
    initErrorLog(dataFile)
    // Репо для чтения GitHub-релизов в дев-анонсах (публичное, токен не нужен).
    const githubRepo = process.env.GITHUB_REPO?.trim() || 'endpoint-msk/robot'

    if (allowedChats.size === 0) {
        console.warn('[warn] ALLOWED_CHATS пуст — бот не будет реагировать ни в одном чате.')
    }

    if (residentsChatId === null) {
        console.warn('[warn] RESIDENTS_CHAT_ID не задан — резидентами считаются админы любого allowlist-чата.')
    } else {
        console.log(`[residents] резиденты — участники чата ${residentsChatId}`)
    }

    if (adminTargets.length > 0) {
        console.log(`[admin] выдача прав резидентам включена для: ${adminTargets.map((t) => t.key).join(', ')}`)
    } else {
        console.warn('[warn] MAIN_CHAT_ID / LIVE_CHANNEL_ID не заданы — выдача прав резидентам в миниаппе выключена.')
    }

    if (authentikConfig === null) {
        console.warn('[warn] AUTHENTIK_URL/AUTHENTIK_TOKEN не заданы: аккаунты резидентов в Authentik не ведутся.')
    } else if (residentsChatId === null) {
        console.warn('[warn] RESIDENTS_CHAT_ID не задан: аккаунты Authentik выдаются только кнопкой дева, на выход из чата бот не реагирует.')
    } else {
        console.log(`[access] аккаунты Authentik: ${authentikConfig.baseUrl}, группа «${authentikConfig.group}»`)
    }
    if (authentikConfig !== null && outlineConfig === null) {
        console.warn('[warn] OUTLINE_URL/OUTLINE_TOKEN не заданы: вышедшего вики выкинет сама, но не раньше часа после его входа.')
    }

    if ((forwardFrom === null) !== (forwardTo === null)) {
        console.warn('[warn] FORWARD_FROM_CHAT и FORWARD_TO_CHAT должны быть заданы вместе — форвардинг отключён.')
    }

    const storage = new Storage(dataFile)
    await storage.load()

    const tg = new TelegramClient({
        apiId,
        apiHash,
        // Путь к сессии тоже настраиваемый: в контейнере он обязан лежать в примонтированном
        // томе, иначе пересборка образа теряет сессию вместе со всем слоем.
        storage: process.env.SESSION_FILE?.trim() || 'bot.session',
        // Группируем сообщения одного альбома (media group) и отдаём их пачкой
        // в onMessageGroup, иначе форвардер разбивал бы альбом на отдельные посты.
        updates: { messageGroupingInterval: 250 },
    })

    // Единый источник правды «кто резидент/админ». Сейчас поверх Telegram
    // (участник чата резидентов); при переходе на Authentik меняется только эта реализация.
    const residents = createTelegramResidentDirectory(tg, allowedChats, residentsChatId)
    const issuesInvite = issuesChannelId === null ? null : async (userId: number) => {
        if (!(await residents.confirmResidency(userId))) return null
        const link = await createIssuesInvite(tg, issuesChannelId)
        await rememberIssuesUser(storage, issuesChannelId, userId)
        return link
    }
    const webappUrl = webappConfig?.publicUrl ?? null

    const dp = new LocalizedDispatcher(tg, storage)
    // Единый обработчик ошибок: логируем (а console.error форвардит в личку dev'ам)
    // и гасим, чтобы упавший хендлер не ронял обработку остальных апдейтов.
    dp.onError((err, update) => {
        console.error(`[dispatcher] ошибка в обработчике ${update.name}:`, err)
        return true
    })
    // livechat guard регистрируем ПЕРВЫМ — чтобы служебные сообщения о входе/выходе
    // были перехвачены и удалены до того, как доберутся до других хендлеров.
    if (liveChatId !== null) {
        registerLiveChatGuard(dp, tg, liveChatId)
        console.log(`[livechat] guard active for chat ${liveChatId}`)
    }
    // A matching command handler can consume a channel post before it is forwarded.
    if (issuesChannelId !== null && residentsChatId !== null) {
        registerForwarder(dp, tg, issuesChannelId, residentsChatId)
        console.log(`[forward] forwarding ${issuesChannelId} -> ${residentsChatId}`)
    } else if (issuesChannelId !== null) {
        console.warn('[warn] ISSUES_CHANNEL_ID задан, но RESIDENTS_CHAT_ID нет. Пересылка постов «ищью» отключена.')
    }
    // presence-хендлеры регистрируем РАНЬШЕ — чтобы /start в личке ловил presence,
    // а групповой /start (алиас /help) — общий обработчик ниже
    registerPresenceHandlers(dp, { client: tg, storage, residents })
    registerMenuHandlers(dp, { client: tg, storage, residents, printerUrl, printerAuth, webappUrl, createIssuesInvite: issuesInvite })
    registerHandlers(dp, { client: tg, storage, allowedChats, residents, webappUrl })
    if (issuesInvite) registerIssuesHandlers(dp, { client: tg, residents, createInvite: issuesInvite })
    if (webappUrl || issuesInvite) {
        registerOnboardingHandlers(dp, { client: tg, storage, residents, residentsChatId, webappUrl, createIssuesInvite: issuesInvite })
    }
    // Кнопка «Приду» из зова в личку — часть подсистемы хостинга, живёт только с миниаппом.
    if (webappConfig !== null) {
        registerHostingInviteHandlers(dp, { client: tg, storage, residents, allowedChats, tzOffsetMinutes: hostingTzOffset })
        // Кнопки «Беру» / «Не смогу» под просьбой подхватить чужой визит.
        registerHostingTransferHandlers(dp, { client: tg, storage, webappUrl: webappConfig.publicUrl })
        // Кнопки «Буду» / «Не смогу» под напоминанием о визите.
        registerVisitReminderHandlers(dp, { client: tg, storage, allowedChats, tzOffsetMinutes: hostingTzOffset })
        // Инлайн резидента: доска спейса и ничьи заявки — отправкой в любой чат.
        registerInlineHandlers(dp, { storage, residents, tzOffsetMinutes: hostingTzOffset })
    }
    // Вступил в чат резидентов - аккаунт Authentik, вышел - доступы сняты отовсюду.
    // Права в чатах снимаются и без Authentik: выдаёт их dev-экран миниаппа.
    if ((residentsChatId !== null && (authentik !== null || adminTargets.length > 0)) || issuesChannelId !== null) {
        registerResidentAccessHandlers(dp, { client: tg, storage, residents, adminTargets, authentik, outline, residentsChatId, issuesChannelId })
    }
    // Пересланный из канала анонсов пост → заготовка ивента. Редактор живёт в миниаппе,
    // поэтому без WEBAPP_URL приёмник бесполезен.
    if (webappConfig !== null && announceChannelId !== null) {
        registerEventIntake(dp, {
            client: tg,
            storage,
            residents,
            channelId: announceChannelId,
            webappUrl: webappConfig.publicUrl,
            dataFile,
        })
        console.log(`[events] приём анонсов из канала ${announceChannelId} включён`)
    } else if (announceChannelId === null) {
        console.warn('[warn] ANNOUNCE_CHANNEL_ID не задан — пересылка постов канала в ивенты отключена.')
    }
    // Резидентские взносы. Живут в миниаппе и в личке; в боте от них остались только
    // кнопка «Я внёс» из DM и тестовые дев-команды.
    registerDuesHandlers(dp, {
        client: tg,
        storage,
        residents,
        allowedChats,
        tzOffsetMinutes: hostingTzOffset,
        devUserIds,
    })
    // Дев-команды бэкапа стейта: /backup (разово) и /autobackup <интервал> (по расписанию).
    if (devUserIds.size > 0) {
        registerBackupHandlers(dp, { client: tg, storage, devUserIds })
    }
    if (printerUrl !== null) {
        setPrinterTimezone(hostingTzOffset)
        registerPrinterHandlers(dp, { client: tg, storage, residents, printerUrl, printerAuth })
        console.log(`[printer] /printer active for ${printerUrl}`)
    } else {
        console.warn('[warn] PRINTER_URL не задан — команда /printer отключена.')
    }
    if (forwardFrom !== null && forwardTo !== null && (forwardFrom !== issuesChannelId || forwardTo !== residentsChatId)) {
        registerForwarder(dp, tg, forwardFrom, forwardTo)
        console.log(`[forward] forwarding ${forwardFrom} -> ${forwardTo}`)
    }

    const self = await tg.start({ botToken })
    console.log(`Logged in as @${self.username ?? self.id} (${self.displayName})`)

    // Конфиг проб аптайма: нужен и миниаппу (витрина «Сервисы»), и шедулеру ниже,
    // поэтому парсится до старта веб-сервера, которому уезжает в deps.
    const statusConfig = parseServiceStatusConfig({
        outlineUrl: process.env.OUTLINE_URL,
        wikiBotUrl: process.env.WIKI_BOT_HEALTH_URL,
        cameraUrl: process.env.CAMERA_MOTION_URL,
        cameraAuth: process.env.CAMERA_MOTION_AUTH,
        alerts: process.env.STATUS_ALERTS,
        residentsChatId,
    })

    // Миниапп хостинга: HTTP-сервер, deep link для кнопок в группах и кнопка меню
    // рядом с полем ввода (web_app; ставится API-вызовом, BotFather не нужен).
    let webappServer: { stop: () => void } | null = null
    if (webappConfig !== null) {
        webappServer = startWebappServer({
            client: tg,
            storage,
            allowedChats,
            residents,
            botToken,
            config: webappConfig,
            devUserIds,
            tzOffsetMinutes: hostingTzOffset,
            githubRepo,
            adminTargets,
            authentik,
            outline,
            wikiUrl: wikiBaseUrl(process.env.OUTLINE_URL),
            hasPrinter: printerUrl !== null,
            createIssuesInvite: issuesInvite,
            lock,
            statusConfig,
            bot: { username: self.username ?? null, name: self.displayName },
        })
        if (self.username) {
            // В группах web_app-кнопки запрещены — используем deep link на Main Mini App
            // (его нужно один раз включить в BotFather, указав тот же WEBAPP_URL). Место
            // каждая кнопка дописывает сама, в `startapp` (см. deeplink.ts).
            const botLink = `https://t.me/${self.username}`
            setHostingMiniappLink(botLink)
            setHostingBoardLink(botLink)
            setInlineMiniappLink(botLink)
            setEventAnnounceLink(botLink)
            setStatusBotLink(botLink)
        }
        // Появился в спейсе — напомнить про сегодняшние заявки без хоста.
        setHostingReminder({ webappUrl: webappConfig.publicUrl, tzOffsetMinutes: hostingTzOffset })
        // Кнопка «Открыть взносы» в личке: в приватном чате web_app-кнопки разрешены,
        // поэтому deep link тут не нужен.
        setDuesMiniappUrl(webappConfig.publicUrl)
        // Чек-ин/чек-аут/MAC-отметки пересобирают доску «кто сегодня в спейсе» (присутствие
        // на ней показывается). Без миниаппа доски нет, хук не ставится — остаётся ручной /inside.
        setPresenceChangeHook(() => {
            void syncHostingBoard(tg, storage, allowedChats, hostingTzOffset).catch((err) =>
                console.error('[hosting-board] presence sync error:', err),
            )
        })
        try {
            await tg.call({
                _: 'bots.setBotMenuButton',
                userId: { _: 'inputUserEmpty' },
                button: { _: 'botMenuButton', text: 'Endpoint', url: webappConfig.publicUrl },
            })
        } catch (err) {
            console.error('[webapp] не удалось установить кнопку меню:', err)
        }
    } else {
        console.warn('[warn] WEBAPP_URL не задан — миниапп хостинга отключён.')
    }

    // После логина: форвардить все ошибки (console.error + process-level) в личку dev'ам.
    // Необработанное исключение роняет процесс - но сначала дописав стейт, иначе
    // подтверждённая пользователю правка ушла бы в никуда.
    installErrorReporting(tg, storage, devUserIds, async () => {
        await flushUndo()
        await storage.drain()
        await drainAudit()
        await drainErrorLog()
    })
    // Жалобы загрузки стейта копятся до этого момента: сама загрузка идёт раньше логина,
    // и console.error там ушёл бы только в докер-лог (см. Storage.takeWarnings).
    for (const w of storage.takeWarnings()) console.error('[storage]', w)
    if (devUserIds.size > 0) {
        console.log(`[errors] критичные ошибки идут в личку (остальное — в журнал /errors): ${[...devUserIds].join(', ')}`)
    }

    // Список команд, который Telegram показывает по / в меню.
    // Большинство админских команд показываем только админам группы; /inside — всем участникам.
    const helpCommand = () => BotCommands.cmd('help', tr('Справка по командам', 'Command help'))
    const memberCommands = () => [
        insideCommand(),
        BotCommands.cmd('komanda', tr('команда', 'Team')),
        BotCommands.cmd('goals', tr('Показать текущий сбор', 'Show the current fundraiser')),
        BotCommands.cmd('history', tr('Прошлые сборы: /history [период]', 'Past fundraisers: /history [period]')),
    ]
    const adminCommands = () => [
        ...memberCommands(),
        BotCommands.cmd('goalsmute', tr('Вкл/выкл автоотправку сбора в этот чат', 'Toggle daily fundraiser posts')),
        BotCommands.cmd('donate', tr('Добавить донат: /donate <сумма> <ник>', 'Add a donation: /donate <amount> <username>')),
        BotCommands.cmd('remove', tr('Удалить донат: /remove <номер|ник> [сумма]', 'Remove a donation: /remove <rank|username> [amount]')),
        BotCommands.cmd('setgoal', tr('Задать цель текущего сбора (0 — снять)', 'Set the fundraiser goal (0 to clear)')),
        BotCommands.cmd('settitle', tr('Изменить тему сбора', 'Change the fundraiser title')),
        BotCommands.cmd('setdesc', tr('Изменить описание сбора (реквизиты/ссылки)', 'Change the fundraiser description')),
        BotCommands.cmd('setresetday', tr('День сброса сбора (1–29)', 'Set the fundraiser reset day (1–29)')),
        BotCommands.cmd('announcemute', tr('Вкл/выкл анонсы (обновления/объявления) в этот чат', 'Toggle bot updates and announcements')),
        BotCommands.cmd('boardmute', tr('Вкл/выкл доску «кто сегодня в спейсе» в этом чате', 'Toggle the space board in this chat')),
        BotCommands.cmd('eventmute', tr('Вкл/выкл анонсы новых ивентов в этот чат', 'Toggle new event announcements')),
        BotCommands.cmd('export', tr('Выгрузить донаты в CSV (all — за все периоды)', 'Export donations to CSV (all for every period)')),
        helpCommand(),
    ]
    try {
        for (const language of ['en', 'ru'] as const) {
            await withLocale(language, async () => {
                const langCode = language === 'ru' ? 'ru' : undefined
                await tg.setMyCommands({ commands: [...memberCommands(), helpCommand()], scope: BotCommands.allGroups, langCode })
                await tg.setMyCommands({ commands: adminCommands(), scope: BotCommands.allGroupAdmins, langCode })
                await tg.setMyCommands({ commands: privateCommands(), scope: BotCommands.allPrivate, langCode })
            })
        }
        // Дефолтный scope — пустой
        await tg.setMyCommands({ commands: null })
    } catch (err) {
        console.error('[warn] failed to register bot commands:', err)
    }

    // Отметки «кто пришёл» считаются с первого запуска, где они есть: подтверждённые
    // раньше визиты засчитаны как состоявшиеся (см. visitOutcome).
    await ensureVisitsSince(storage, hostingTzOffset)
    const scheduler = startMonthlyScheduler(tg, storage)
    const dailyPoster = startDailyFundraiserPoster(tg, storage, allowedChats)
    // Шедулер бэкапов поднимаем всегда: расписания лежат в стейте и переживают рестарт,
    // даже если DEV_USER_IDS временно пуст (иначе включённый бэкап тихо перестал бы ходить).
    const backups = startBackupScheduler(tg, storage, devUserIds)
    // Взносы: тик открывает период, когда настал день сбора (и добирает пропущенный за простой).
    const dues = startDuesScheduler(tg, storage, residents, hostingTzOffset)
    const presence = startPresenceScheduler(tg, storage, residents)
    // Доска «кто сегодня в спейсе» — часть подсистемы хостинга: только при включённом миниаппе.
    const hostingBoard = webappConfig !== null
        ? startHostingBoardScheduler(tg, storage, allowedChats, hostingTzOffset)
        : null
    // Напоминания гостям о своих визитах: заявки заводятся только в миниаппе, без него
    // напоминать не о чем.
    const visitReminders = webappConfig !== null
        ? startVisitReminderScheduler(tg, storage, hostingTzOffset, webappConfig.publicUrl)
        : null
    // Гостям про отметки резидентов «я приду»: подписываются они в миниаппе.
    const attendAlerts = webappConfig !== null
        ? startAttendAlertScheduler(tg, storage, residents, devUserIds, hostingTzOffset, webappConfig.publicUrl)
        : null
    // Знакомство живёт в миниаппе. Включается один раз: всех нынешних резидентов
    // записываем прошедшими, иначе оно разом открылось бы у всего спейса.
    const onboardingSeeder = webappUrl || issuesInvite ? startOnboardingSeeder(storage, residents) : null
    const issuesReconciler = issuesChannelId !== null ? startIssuesReconciler(tg, residents, storage, issuesChannelId) : null
    // Страховка на выход из чата, проспанный ботом: сверка аккаунтов с составом раз в час.
    const accessReconciler =
        authentik !== null && residentsChatId !== null
            ? startAccessReconciler({ client: tg, residents, adminTargets, authentik, outline })
            : null
    const printerWatcher = printerUrl !== null ? startPrinterCompletionWatcher(tg, storage, printerUrl, printerAuth) : null
    const cameraMotionConfig = parseCameraMotionConfig({
        url: process.env.CAMERA_MOTION_URL,
        auth: process.env.CAMERA_MOTION_AUTH,
        viewUrl: process.env.CAMERA_VIEW_URL,
    })
    let cameraMotion: { stop: () => void } | null = null
    if (cameraMotionConfig !== null && residentsChatId !== null) {
        cameraMotion = startCameraMotionAlerts(tg, storage, residentsChatId, cameraMotionConfig)
        console.log(`[camera] motion alerts from ${cameraMotionConfig.feedUrl} to ${residentsChatId}`)
    } else if (cameraMotionConfig !== null) {
        console.warn('[warn] CAMERA_MOTION_URL задан, но RESIDENTS_CHAT_ID нет — оповещениям о движении некуда писать.')
    }

    // Аптайм сервисов спейса. Пробы идут всегда (история нужна и без тревог), а писать
    // в чат разрешает только STATUS_ALERTS: дев-стенд знает тот же RESIDENTS_CHAT_ID,
    // и без флага каждая тревога приходила бы в чат дважды.
    const statusDeps = {
        client: tg,
        storage,
        residents,
        config: statusConfig,
        webappUrl: webappConfig?.publicUrl ?? null,
    }
    const serviceStatus = startServiceStatus(statusDeps)
    registerServiceStatusHandlers(dp, statusDeps)
    console.log(
        statusConfig.alertChatId === null
            ? '[status] пробы сервисов идут, тревоги выключены (STATUS_ALERTS)'
            : `[status] тревоги о сбоях сервисов уходят в чат ${statusConfig.alertChatId}`,
    )

    let macPoller: { stop: () => void; triggerNow: () => Promise<void> } | null = null
    if (keeneticConfig !== null) {
        macPoller = startMacPresencePoller(tg, storage, residents, new KeeneticClient(keeneticConfig))
        console.log(`[keenetic] MAC presence poller active for ${keeneticConfig.baseUrl}`)
    } else {
        console.warn('[warn] KEENETIC_URL/LOGIN/PASSWORD не заданы — авто-отметки по MAC отключены.')
        // Поллера нет, а значит снимать авто-отметки некому: оставшиеся с прошлого запуска
        // висели бы вечно и показывали людей в пустом спейсе.
        await dropMacPresence(tg, storage, residents, 'поллер MAC выключен')
    }

    // Дев-команда: что живо внутри процесса. Наружу (/healthz) уходит только вердикт,
    // а разбираться «кто именно отвалился» надо здесь.
    if (devUserIds.size > 0) {
        dp.onNewMessage(filters.and(filters.chat('user'), filters.command('status')), async (msg) => {
            if (!msg.sender || msg.sender.type !== 'user') return
            if (!devUserIds.has(msg.sender.id)) return
            const health = healthSnapshot()
            const write = storage.writeHealth()
            const state = storage.get()
            let sizeKb = 0
            try {
                sizeKb = Math.round((await stat(dataFile)).size / 1024)
            } catch {
                // файла ещё нет - не повод молчать про остальное
            }
            const ago = (ms: number | null): string => (ms === null ? tr('ни разу', "never") : tr(`${Math.round(ms / 1000)} с назад`, `${Math.round(ms / 1000)} sec ago`))
            // Лимиты API: молча отданный 429 иначе виден только в логах прокси, а по нему
            // и понятно, ошиблись ли мы с полками или кто-то действительно долбится.
            const rateLimitLines = (): string[] => {
                const limits = rateLimitStats()
                if (limits.throttled.length === 0) return ['', tr(`Лимиты API: отказов не было, бакетов ${limits.buckets}`, `API limits: no rejections, ${limits.buckets} buckets`)]
                const total = limits.throttled.reduce((sum, s) => sum + s.count, 0)
                return [
                    '',
                    tr(`Лимиты API: ${total} отказов, последний ${ago(Date.now() - limits.lastAt)}, бакетов ${limits.buckets}`, `API limits: ${total} rejections, last ${ago(Date.now() - limits.lastAt)}, ${limits.buckets} buckets`),
                    ...limits.throttled.slice(0, 5).map((s) => `• ${s.scope} — ${s.count}`),
                ]
            }
            const lines = [
                tr(`Аптайм: ${Math.round(health.uptimeMs / 60_000)} мин`, `Uptime: ${Math.round(health.uptimeMs / 60_000)} min`),
                tr(`Стейт: ${sizeKb} КБ, запись ${write.lastError ? `СБОЙ (${write.lastError})` : 'в порядке'}`,
                    `State: ${sizeKb} KB, writes ${write.lastError ? `FAILED (${write.lastError})` : 'OK'}`),
                '',
                tr('Компоненты:', "Components:"),
                ...health.components.map((c) => `${c.healthy ? '✅' : '⚠️'} ${c.name} - ${ago(c.ageMs)}${c.note ? ` (${c.note})` : ''}`),
                '',
                tr(`Заявок: ${Object.keys(state.hostingRequests).length}, ивентов: ${Object.keys(state.events).length}, внутри: ${Object.keys(state.presence).length}`, `Visit requests: ${Object.keys(state.hostingRequests).length}, events: ${Object.keys(state.events).length}, checked in: ${Object.keys(state.presence).length}`),
                ...rateLimitLines(),
            ]
            await msg.answerText(lines.join('\n'))
        })
    }

    // Дев-команда: последние ошибки из журнала. В личку форвардится только критичное,
    // остальное (роутер, dispatcher, внешние сбои) копится молча и смотрится отсюда.
    if (devUserIds.size > 0) {
        const ERRORS_LIMIT = 20
        const ERROR_LINE_LEN = 220
        const fmtAt = (iso: string): string => {
            const shifted = new Date(new Date(iso).getTime() + hostingTzOffset * 60_000).toISOString()
            return `${shifted.slice(8, 10)}.${shifted.slice(5, 7)} ${shifted.slice(11, 16)}`
        }
        dp.onNewMessage(filters.and(filters.chat('user'), filters.command('errors')), async (msg) => {
            if (!msg.sender || msg.sender.type !== 'user') return
            if (!devUserIds.has(msg.sender.id)) return
            const entries = await readRecentErrors(ERRORS_LIMIT)
            if (entries.length === 0) {
                await msg.answerText(tr('Журнал ошибок пуст.', "The error log is empty."))
                return
            }
            const lines = entries.map((e) => {
                // Первая строка текста: у стек-трейсов это само сообщение, детали — в файле.
                const head = (e.text.split('\n')[0] ?? '').trim()
                const short = head.length > ERROR_LINE_LEN ? `${head.slice(0, ERROR_LINE_LEN)}…` : head
                return `${fmtAt(e.at)}  ${short}`
            })
            await msg.answerText([tr(`Последние ошибки (${entries.length}):`, `Recent errors (${entries.length}):`), '', ...lines].join('\n'))
        })
        console.log(`[error-log] /errors enabled for dev users: ${[...devUserIds].join(', ')}`)
    }

    // Дев-команда: форсировать опрос Keenetic и пересчёт авто-отметок прямо сейчас.
    if (devUserIds.size > 0) {
        dp.onNewMessage(filters.and(filters.chat('user'), filters.command('forcemacupdate')), async (msg) => {
            if (!msg.sender || msg.sender.type !== 'user') return
            if (!devUserIds.has(msg.sender.id)) return
            if (macPoller === null) {
                await msg.answerText(tr('Поллер MAC выключен (нет KEENETIC_*).', "MAC polling is disabled (KEENETIC_* is unset)."))
                return
            }
            try {
                await macPoller.triggerNow()
                await msg.answerText(tr('Готово: опросил Keenetic и пересчитал отметки.', "Keenetic polled and check-ins updated."))
            } catch (err) {
                console.error('[keenetic] forcemacupdate failed:', err)
                await msg.answerText(tr('Ошибка при опросе Keenetic — см. логи.', "Keenetic polling failed. See the logs."))
            }
        })
        console.log(`[keenetic] /forcemacupdate enabled for dev users: ${[...devUserIds].join(', ')}`)
    }

    /** Сколько ждём дозаписи стейта на выключении: дальше докер всё равно пришлёт SIGKILL. */
    const DRAIN_TIMEOUT_MS = 5_000
    let shuttingDown = false
    const shutdown = async (signal: string) => {
        if (shuttingDown) return
        shuttingDown = true
        console.log(`[shutdown] ${signal}`)
        scheduler.stop()
        dailyPoster.stop()
        backups.stop()
        dues.stop()
        presence.stop()
        hostingBoard?.stop()
        visitReminders?.stop()
        attendAlerts?.stop()
        onboardingSeeder?.stop()
        issuesReconciler?.stop()
        accessReconciler?.stop()
        printerWatcher?.stop()
        cameraMotion?.stop()
        serviceStatus.stop()
        macPoller?.stop()
        webappServer?.stop()
        // Записи в Storage поставлены в очередь и могут быть ещё в полёте: без ожидания
        // подтверждённая пользователю правка (донат, одобренный визит, чек-ин) терялась.
        // Личка, отложенная до конца отсчёта «Вернуть» (src/undo.ts), уходит сейчас.
        await Promise.race([
            Promise.all([flushUndo().then(() => storage.drain()), drainAudit(), drainErrorLog()]),
            new Promise((resolve) => setTimeout(resolve, DRAIN_TIMEOUT_MS)),
        ])
        await tg.destroy()
        process.exit(0)
    }
    process.once('SIGINT', () => void shutdown('SIGINT'))
    process.once('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
