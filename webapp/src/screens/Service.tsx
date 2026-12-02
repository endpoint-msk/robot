// Экран одного сервиса: крупно «сколько лежит / аптайм», причина словами, строка тревоги,
// полоска 30 дней и чеклист подпроверок (у камеры — плеер/запись/движение). Данные берём
// из того же `status.overview`: отдельной ручки на сервис нет, список небольшой.

import { tr } from '../i18n'
import { Fragment, type ReactNode, useEffect } from 'react'
import { api } from '../api'
import { icons } from '../icons'
import { useRemote } from '../remote'
import { pop, useParams } from '../store'
import type { ServiceId, ServiceView, StatusOverview } from '../types'
import { BackRow, ErrorState, Header, SectionTitle, Sep } from '../components/common'
import { Screen } from '../components/Screen'
import { Swap } from '../components/Swap'
import { SkRows } from '../components/skeleton'
import { fmtDayMonth } from '../dates'
import { DayStrip, minutesWord, serviceSub, serviceTitle, StatePill, uptimeText } from '../components/status'

export function Service() {
  const params = useParams()
  const id = params.serviceId as ServiceId
  const { data, error, pending, reload } = useRemote(() => api<StatusOverview>('status.overview'), [id])

  const s = data?.services.find((x) => x.id === id) ?? null
  // Сервис не настроен на этом стенде: список на него не ведёт, но диплинк мог протухнуть.
  // Молча назад, как с любым устаревшим адресом.
  const missing = data !== undefined && data !== null && s === null
  useEffect(() => {
    if (missing) pop()
  }, [missing])

  const frame = (body: ReactNode) => (
    <Screen>
      <BackRow label={tr('Сервисы', 'Services')} />
      <Header title={serviceTitle(id)} subtitle={serviceSub(id)} />
      <Swap loading={!data && !error} skeleton={pending ? <SkRows count={3} avatar /> : null}>
        {body}
      </Swap>
    </Screen>
  )

  if (error) return frame(<ErrorState onRetry={reload} />)
  if (!data) return frame(null)
  if (!s) return frame(null)

  return frame(
    <>
      <HeroCard s={s} />
      <ChecklistCard s={s} />
      <SectionTitle>
        {tr('30 дней', '30 days')}
        <span className="aside">{s.uptime === null ? '' : uptimeText(s.uptime) + ' %'}</span>
      </SectionTitle>
      <div className="card strip-card">
        <DayStrip days={s.days} tall />
        <div className="svc-foot">
          <span>{firstDayLabel(s)}</span>
          <span>{tr('сегодня', 'today')}</span>
        </div>
      </div>
    </>,
  )
}

function HeroCard({ s }: { s: ServiceView }) {
  const inc = s.incident
  // Крупное место всегда занимает число, а не слово: состояние уже сказала капсула, а
  // «РАБОТАЕТ» кеглем 72 читалось баннером и ничего не добавляло. У живого сервиса это
  // аптайм за 30 дней, у лежащего — сколько он лежит.
  if (!inc) {
    return (
      <div className="card svc-hero">
        <div className="hero-top">
          <StatePill state={s.state} />
          {s.metric ? <span className="hero-since">{s.metric}</span> : null}
        </div>
        <div className="hero-num">
          {s.uptime === null ? '—' : <>{uptimeText(s.uptime)}<span className="num-unit">%</span></>}
        </div>
        <div className="hero-cap">{tr('аптайм за 30 дней', 'uptime over 30 days')}</div>
        <div className="hero-text">{calmText(s.id)}</div>
      </div>
    )
  }
  return (
    <div className="card svc-hero">
      <div className="hero-top">
        <StatePill state={s.state} />
        <span className="hero-since">{tr(`с ${inc.clock}`, `since ${inc.clock}`)}</span>
      </div>
      <div className="hero-num">{heroNum(inc.minutes)}</div>
      <div className="hero-cap">{inc.kind === 'slow' ? tr('тормозит', 'running slow') : tr('не работает', 'down')}</div>
      {s.note ? <div className="hero-text">{capitalize(s.note)}.{consequence(s.id) ? ` ${consequence(s.id)}` : ''}</div> : null}
      {inc.ackBy ? (
        <>
          <Sep />
          <div className="row hero-row">
            <div className="row-icon" style={{ background: 'var(--blue)' }}>{icons.person(18)}</div>
            <span className="row-label">{tr('Разбирается', 'On it')}<span className="row-sublabel">{inc.ackBy}</span></span>
          </div>
        </>
      ) : null}
    </div>
  )
}

// Крупное число = длительность: «13 мин» → «13» + «мин», «3 ч 40 мин» → «3» + «ч 40 мин».
function heroNum(minutes: number): ReactNode {
  const w = minutesWord(minutes)
  const i = w.indexOf(' ')
  if (i < 0) return w
  return <>{w.slice(0, i)}<span className="num-unit">{w.slice(i + 1)}</span></>
}

function ChecklistCard({ s }: { s: ServiceView }) {
  const items = checklist(s)
  if (items.length === 0) return null
  return (
    <>
      <SectionTitle>{tr('Что проверяем', 'What we check')}</SectionTitle>
      <div className="card">
        {items.map((it, i) => (
          <Fragment key={it.label}>
            {i > 0 ? <Sep inset="icon" /> : null}
            <div className="row">
              <div className="row-icon" style={{ background: 'var(--gray)' }}>{it.icon}</div>
              <span className="row-label">{it.label}{it.sub ? <span className="row-sublabel">{it.sub}</span> : null}</span>
              <span className="row-right"><span className={`ob-tag ${it.tone}`}>{it.state}</span></span>
            </div>
          </Fragment>
        ))}
      </div>
    </>
  )
}

type Check = { label: string; sub?: string; state: string; tone: 'green' | 'warn' | 'down' | 'gray'; icon: ReactNode }

// Подпроверки — пояснение к одному показателю пробы, а не отдельные измерения: сервер
// шлёт сводный state + note, здесь мы раскладываем его на «что это значит».
function checklist(s: ServiceView): Check[] {
  if (s.id === 'camera') {
    const down = s.state === 'down'
    const slow = s.state === 'slow'
    // Лента и запись падают независимо: сервер отдаёт metric (возраст клипа или отклик)
    // только когда страница ответила. Нет metric при down - не ответила сама лента, и
    // «Плеер: работает» было бы ложью.
    const feedDown = down && s.metric === null
    return [
      {
        label: tr('Плеер', 'Player'),
        sub: feedDown ? (s.note ?? tr('не отвечает', 'not responding')) : s.metric?.includes('отклик') ? s.metric : tr('лента отвечает', 'feed responds'),
        state: feedDown ? tr('не отвечает', 'down') : tr('работает', 'up'),
        tone: feedDown ? 'down' : 'green',
        icon: icons.camera(18),
      },
      {
        label: tr('Запись', 'Recording'),
        sub: s.metric?.includes('клип') ? s.metric : tr('клип каждые 5 мин', 'a clip every 5 min'),
        state: feedDown ? tr('не знаем', 'unknown') : down ? tr('стоит', 'stalled') : slow ? tr('отстаёт', 'lagging') : tr('идёт', 'running'),
        tone: feedDown ? 'gray' : down ? 'down' : slow ? 'warn' : 'green',
        icon: icons.clock(18, '#fff'),
      },
      {
        label: tr('Движение', 'Motion'),
        sub: tr('разбор клипов', 'clip analysis'),
        state: down ? tr('ждёт', 'waiting') : tr('в строю', 'up'),
        tone: down ? 'gray' : 'green',
        icon: icons.chart(18, '#fff'),
      },
    ]
  }
  if (s.id === 'robot') {
    return [
      { label: tr('Команды и мини-апп', 'Commands and app'), state: s.state === 'down' ? tr('молчит', 'silent') : tr('отвечают', 'up'), tone: s.state === 'down' ? 'down' : 'green', icon: icons.robot(18) },
      { label: tr('Шедулеры', 'Schedulers'), sub: s.note?.includes('не отвечает') ? s.note : tr('пульс в норме', 'pulse ok'), state: s.state === 'slow' ? tr('отвал', 'degraded') : tr('крутятся', 'up'), tone: s.state === 'slow' ? 'warn' : 'green', icon: icons.clock(18, '#fff') },
    ]
  }
  return []
}

const calmText = (id: ServiceId): string => {
  switch (id) {
    case 'camera':
      return tr('Запись идёт, клипы приходят по расписанию, разбор движения не отстаёт.', 'Recording runs, clips arrive on schedule, motion analysis keeps up.')
    case 'wiki':
      return tr('Вики отвечает на проверки здоровья.', 'The wiki answers health checks.')
    case 'wiki-bot':
      return tr('Бот отвечает, правки вики доходят до канала.', 'The bot responds; wiki edits reach the channel.')
    case 'robot':
      return tr('Команды, мини-апп и фоновые задачи в строю.', 'Commands, the mini app and background jobs are up.')
  }
}

const consequence = (id: ServiceId): string | null => {
  switch (id) {
    case 'camera':
      return tr('Пока запись стоит, о движении в спейсе робот не узнает.', "While recording is down, the robot won't see motion in the space.")
    case 'wiki-bot':
      return tr('Правки вики в канал пока не попадают.', "Wiki edits aren't reaching the channel.")
    default:
      return null
  }
}

const firstDayLabel = (s: ServiceView): string => (s.days[0] ? fmtDayMonth(s.days[0].dateKey) : '')

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
