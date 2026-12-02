// Общие кусочки дашборда сервисов: плитка-иконка, капсула состояния, полоска по дням,
// форматтеры. Живут отдельно от экранов, потому что их два (список и сам сервис) и оба
// рисуют и строку сервиса, и полоску.

import { tr } from '../i18n'
import { icons } from '../icons'
import { fmtDayMonth, weekdaysFull, weekdayIdx } from '../dates'
import type { ServiceDayView, ServiceId, ServiceIncidentView, ServiceState } from '../types'

// Функцией, а не константой: tr() на уровне модуля заморозил бы язык на момент импорта,
// а язык меняется в настройках без перезагрузки (как tabLabels и monthsGen).
const titles = (): Record<ServiceId, string> => ({
  robot: tr('Робот', 'Robot'),
  wiki: tr('Вики', 'Wiki'),
  'wiki-bot': tr('Вики-бот', 'Wiki bot'),
  camera: tr('Камера', 'Camera'),
})

export const serviceTitle = (id: ServiceId): string => titles()[id]

export const serviceSub = (id: ServiceId): string => {
  switch (id) {
    case 'robot':
      return tr('бот и мини-апп', 'bot and mini app')
    case 'wiki':
      return 'wiki.endpoint.moscow'
    case 'wiki-bot':
      return tr('правки вики в канал', 'wiki edits to the channel')
    case 'camera':
      return tr('запись и движение', 'recording and motion')
  }
}

const ICON_TINT: Record<ServiceId, string> = {
  robot: 'var(--blue)',
  wiki: 'var(--indigo)',
  'wiki-bot': 'var(--purple)',
  camera: 'var(--chart-blue)',
}

export function ServiceIcon({ id }: { id: ServiceId }) {
  const glyph = id === 'camera' ? icons.camera(18) : id === 'wiki' ? icons.doc(18, '#fff') : id === 'wiki-bot' ? icons.feed(18) : icons.robot(18)
  return <div className="row-icon" style={{ background: ICON_TINT[id] }}>{glyph}</div>
}

export function StatePill({ state }: { state: ServiceState }) {
  if (state === 'unknown') return <span className="ob-tag gray">{tr('нет данных', 'no data')}</span>
  const tone = state === 'up' ? 'green' : state === 'slow' ? 'warn' : 'down'
  const text = state === 'up' ? tr('работает', 'up') : state === 'slow' ? tr('тормозит', 'slow') : tr('сбой', 'down')
  return <span className={`ob-tag ${tone}`}>{text}</span>
}

/** Пауза в человеческом виде: «2 мин», «13 мин», «3 ч 40 мин». Неразрывные пробелы. */
export const minutesWord = (min: number): string => {
  const m = Math.max(0, Math.round(min))
  if (m < 60) return `${m} ${tr('мин', 'min')}`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest === 0 ? `${h} ${tr('ч', 'h')}` : `${h} ${tr('ч', 'h')} ${rest} ${tr('мин', 'min')}`
}

/** Аптайм: 100 без хвоста, иначе два знака («99,97»). Запятая в ru, точка в en. */
export const uptimeText = (uptime: number): string => {
  const pct = uptime * 100
  const s = pct >= 99.995 ? '100' : pct.toFixed(2)
  return tr(s.replace('.', ','), s)
}

export const incidentDayLabel = (n: ServiceIncidentView, todayKey: string): string => {
  // Сегодня/вчера — словом, дальше датой (а не днём недели): «Суббота» у сбоя
  // трёхнедельной давности ничего не говорит, нужна дата.
  const diff = daysBetween(n.dayKey, todayKey)
  const day = diff === 0
    ? tr('сегодня', 'today')
    : diff === 1
      ? tr('вчера', 'yesterday')
      : fmtDayMonth(n.dayKey)
  const span = n.clockEnd ? `${n.clock}–${n.clockEnd}` : `с ${n.clock}`
  return `${day}, ${span}`
}

const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

// --- Полоска по дням --------------------------------------------------------
// День — столбик. Сбой отрезает его низ зазором цвета карточки: разрез читается формой,
// а не только цветом (зелёный и красный у iOS расходятся на ΔE 6,8 при дейтеранопии).
// Доля куска от простоя — на log-шкале с полом: 3 минуты из 1440 иначе не видно.
//
// Подсказки по тапу нет намеренно: столбик шириной 10 px — непопадаемая цель, курсора
// в вебвью нет, а всплывашка над полоской вылезала за карточку в шапку. Полоску
// окидывают взглядом, подробности про каждый сбой лежат списком в «Что случилось».
// Для озвучки день подписан aria-label.

const sliceFrac = (minutes: number): number => Math.min(0.62, 0.14 + Math.log2(1 + minutes) / 18)

export function DayStrip({ days, tall = false }: { days: ServiceDayView[]; tall?: boolean }) {
  return (
    <div className={`day-strip${tall ? ' tall' : ''}`}>
      {days.map((d) => {
        const down = d.downMinutes > 0
        const slow = !down && d.slowMinutes > 0
        const none = d.uptime === null
        return (
          <div key={d.dateKey} className="day-bar" aria-label={dayLabel(d)}>
            {none
              ? <i className="db-none" />
              : (
                <>
                  <i className="db-up" />
                  {down || slow
                    ? <i className={down ? 'db-down' : 'db-slow'} style={{ height: `${Math.round(sliceFrac(down ? d.downMinutes : d.slowMinutes) * 100)}%` }} />
                    : null}
                </>
              )}
          </div>
        )
      })}
    </div>
  )
}

const dayLabel = (d: ServiceDayView): string => {
  const day = dayWord(d.dateKey)
  if (d.uptime === null) return `${day} — ${tr('данных нет', 'no data')}`
  if (d.downMinutes > 0) return `${day} — ${tr('лежал', 'down')} ${minutesWord(d.downMinutes)}`
  if (d.slowMinutes > 0) return `${day} — ${tr('тормозил', 'slow')} ${minutesWord(d.slowMinutes)}`
  return `${day} — ${tr('весь день работал', 'up all day')}`
}

const dayWord = (k: string): string => `${weekdaysFull()[weekdayIdx(k)]}, ${fmtDayMonth(k)}`
