// Аптайм сервисов спейса: робот, вики, вики-бот, камера. Резидентский раздел, вход из
// настроек. Данные - `status.overview` (src/service-status.ts): последняя проба, доля
// удачных за 30 дней, полоска по дням и список сбоев. Тап по сервису открывает его экран.

import { tr } from '../i18n'
import { Fragment, type ReactNode } from 'react'
import { api } from '../api'
import { icons } from '../icons'
import { useRemote } from '../remote'
import { hoursNum } from '../stats'
import { push } from '../store'
import type { ServiceId, ServiceIncidentView, ServiceView, StatusOverview } from '../types'
import { BackRow, ErrorState, Footnote, Header, SectionTitle, Sep } from '../components/common'
import { Screen } from '../components/Screen'
import { Swap } from '../components/Swap'
import { SkRows } from '../components/skeleton'
import { DayStrip, incidentDayLabel, minutesWord, ServiceIcon, serviceSub, serviceTitle, StatePill, uptimeText } from '../components/status'

export function Services() {
  const { data, error, pending, reload } = useRemote(() => api<StatusOverview>('status.overview'), [])

  const frame = (body: ReactNode, sub?: ReactNode) => (
    <Screen>
      <BackRow label={tr('Настройки', 'Settings')} />
      <Header title={title(data)} subtitle={sub} />
      <Swap loading={!data && !error} skeleton={pending ? <SkRows count={4} avatar /> : null}>
        {body}
      </Swap>
    </Screen>
  )

  if (error) return frame(<ErrorState onRetry={reload} />)
  if (!data) return frame(null)

  const down = data.services.filter((s) => s.state === 'down')
  const slow = data.services.filter((s) => s.state === 'slow')
  const sub = headSub(down, slow)

  return frame(
    <>
      <SummaryCard data={data} />

      <SectionTitle>
        {tr('Сервисы', 'Services')}
        <span className="aside">{tr('30 дней', '30 days')}</span>
      </SectionTitle>
      <div className="card">
        {data.services.map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 ? <Sep inset="icon" /> : null}
            <ServiceRow s={s} />
          </Fragment>
        ))}
      </div>

      {data.incidents.length > 0 && (
        <>
          <SectionTitle>{tr('Что случилось', 'What happened')}</SectionTitle>
          <div className="card">
            {data.incidents.map((n, i) => (
              <Fragment key={n.id}>
                {i > 0 ? <Sep inset="icon" /> : null}
                <IncidentRow n={n} todayKey={data.todayKey} />
              </Fragment>
            ))}
          </div>
        </>
      )}

      {!data.alertsOn && (
        <Footnote>{tr('Тревоги о сбоях в чат резидентов сейчас выключены на этом стенде.', 'Downtime alerts to the residents chat are off on this instance.')}</Footnote>
      )}
    </>,
    sub,
  )
}

const title = (data: StatusOverview | null): string => {
  if (!data) return tr('Сервисы', 'Services')
  const down = data.services.find((s) => s.state === 'down')
  if (down) return downTitle(down.id)
  if (data.services.some((s) => s.state === 'slow')) return tr('Есть замедления', 'Running slow')
  return tr('Всё работает', 'All systems up')
}

const downTitle = (id: ServiceId): string => {
  switch (id) {
    case 'camera':
      return tr('Камера не пишет', 'Camera is down')
    case 'wiki':
      return tr('Вики не отвечает', 'Wiki is down')
    case 'wiki-bot':
      return tr('Вики-бот не отвечает', 'Wiki bot is down')
    case 'robot':
      return tr('Робот деградировал', 'Robot degraded')
  }
}

const headSub = (down: ServiceView[], slow: ServiceView[]): ReactNode => {
  if (down.length > 0) {
    const first = down[0]!
    const since = first.incident ? tr(`${minutesWord(first.incident.minutes)}`, minutesWord(first.incident.minutes)) : ''
    const ack = first.incident?.ackBy ? tr(` · разбирается ${first.incident.ackBy}`, ` · ${first.incident.ackBy} on it`) : ''
    const rest = down.length > 1 ? tr(` · и ещё ${down.length - 1}`, ` · +${down.length - 1} more`) : ''
    return `${since}${ack}${rest}`
  }
  if (slow.length > 0) return tr(`${slow.length} тормозит`, `${slow.length} running slow`)
  return tr('4 сервиса под присмотром', '4 services watched')
}

function SummaryCard({ data }: { data: StatusOverview }) {
  // Аптайм спейса = худший из сервисов: «99,9 % в среднем» прячет лежащую камеру.
  const known = data.services.filter((s) => s.uptime !== null)
  const worst = known.length ? Math.min(...known.map((s) => s.uptime!)) : null
  const incidentsIn30 = data.incidents.length
  const downMin = data.services.reduce((sum, s) => sum + s.days.reduce((a, d) => a + d.downMinutes, 0), 0)
  return (
    <>
      <SectionTitle>{tr('30 дней', '30 days')}</SectionTitle>
      <div className="card stats3">
        <div className="stat">
          <div className="stat-num">{worst === null ? '—' : <>{uptimeText(worst)}<span className="num-unit">%</span></>}</div>
          <div className="stat-lbl">{tr('аптайм', 'uptime')}</div>
        </div>
        <div className="stat">
          <div className="stat-num">{incidentsIn30}</div>
          <div className="stat-lbl">{tr('сбоя', 'incidents')}</div>
        </div>
        <div className="stat">
          <div className="stat-num">{downNum(downMin)}</div>
          <div className="stat-lbl">{tr('простоя', 'downtime')}</div>
        </div>
      </div>
    </>
  )
}

// Плитка узкая (~77 px текста): «30 мин» целиком резалось до «30 …», а «1 ч 30 мин» не
// влезет и с мелкой единицей. Поэтому одно число и одна единица: минуты до часа, дальше
// часы с десятой, как в статистике.
const downNum = (minutes: number): ReactNode => {
  const m = Math.round(minutes)
  if (m < 1) return '0'
  if (m < 60) return <>{m}<span className="num-unit">{tr('мин', 'min')}</span></>
  return <>{hoursNum(m)}<span className="num-unit">{tr('ч', 'h')}</span></>
}

function ServiceRow({ s }: { s: ServiceView }) {
  return (
    <button type="button" className="svc tappable" onClick={() => push('service', { serviceId: s.id })}>
      <div className="svc-head">
        <ServiceIcon id={s.id} />
        <div className="svc-text">
          <div className="svc-name">{serviceTitle(s.id)}</div>
          <div className="svc-sub">{serviceSub(s.id)}</div>
        </div>
        <StatePill state={s.state} />
        <div className="svc-chev">{icons.chevron()}</div>
      </div>
      <DayStrip days={s.days} />
      <div className="svc-foot">
        <b>{s.uptime === null ? tr('нет данных', 'no data') : uptimeText(s.uptime) + ' %'}</b>
        <span>{s.metric ?? ''}</span>
      </div>
    </button>
  )
}

function IncidentRow({ n, todayKey }: { n: ServiceIncidentView; todayKey: string }) {
  return (
    <div className="row">
      <ServiceIcon id={n.service} />
      <span className="row-label">
        {incidentTitle(n)}
        <span className="row-sublabel">{incidentDayLabel(n, todayKey)}</span>
      </span>
      {n.ongoing
        ? <span className="ob-tag down">{tr(`идёт ${minutesWord(n.minutes)}`, `${minutesWord(n.minutes)} and counting`)}</span>
        : <span className="row-right">{minutesWord(n.minutes)}</span>}
    </div>
  )
}

const incidentTitle = (n: ServiceIncidentView): string => {
  const name = serviceTitle(n.service)
  if (n.kind === 'slow') return n.service === 'camera' ? tr('Камера отставала', 'Camera lagged') : tr(`${name} тормозил`, `${name} was slow`)
  switch (n.service) {
    case 'camera':
      return tr('Камера не писала', 'Camera was down')
    case 'wiki':
      return tr('Вики не отвечала', 'Wiki was down')
    case 'wiki-bot':
      return tr('Вики-бот не отвечал', 'Wiki bot was down')
    case 'robot':
      return tr('Робот деградировал', 'Robot degraded')
  }
}
