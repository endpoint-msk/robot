// Статичные SVG-иконки. Цвет по умолчанию у части иконок зависит от темы (sec());
// компоненты, где они используются, перерисовываются на смене темы, так что цвет
// пересчитывается. Возвращают JSX.Element — встраиваются как {icons.chevron()}.

import type { ReactElement } from 'react'
import { accent, sec } from './theme'

export const icons = {
  chevron: (color?: string): ReactElement => (
    <svg width="7" height="12" viewBox="0 0 7 12">
      <path d="M1 1l5 5-5 5" fill="none" stroke={color || sec(0.3)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  back: (): ReactElement => (
    <svg width="11" height="18" viewBox="0 0 11 18">
      <path d="M9.5 1.5L2 9l7.5 7.5" fill="none" stroke={accent()} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  check: (size: number, color: string, width?: number): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 14 14">
      <path d="M2.5 7.5l3 3L11.5 4" fill="none" stroke={color} strokeWidth={width || 2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** С `time` («19:00») стрелки стоят на этом времени: у заявки и у предложенного переноса. */
  clock: (size: number, color: string, time?: string): ReactElement => {
    const m = time ? /^(\d{1,2}):(\d{2})$/.exec(time) : null
    const hour = m ? ((Number(m[1]) % 12) + Number(m[2]) / 60) * 30 : 0
    const minute = m ? Number(m[2]) * 6 : 0
    return (
      <svg width={size} height={size} viewBox="0 0 18 18">
        <circle cx="9" cy="9" r="7" fill="none" stroke={color} strokeWidth="1.6" />
        {m ? (
          <>
            <path d="M9 9V5.6" transform={`rotate(${hour.toFixed(1)} 9 9)`} fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
            <path d="M9 9V4" transform={`rotate(${minute} 9 9)`} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : (
          <path d="M9 5v4.2l2.6 1.6" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    )
  },
  chart: (size = 17, color = '#fff'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M3 15V9.4M7.6 15V4.2M12.2 15v-7M16 15H2" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  plus: (): ReactElement => (
    <svg width="18" height="18" viewBox="0 0 18 18">
      <path d="M9 3v12M3 9h12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  plusSmall: (): ReactElement => (
    <svg width="14" height="14" viewBox="0 0 18 18">
      <path d="M9 3v12M3 9h12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  ),
  /** Лупа в поле поиска — цвет служебный, как у плейсхолдера. */
  search: (): ReactElement => (
    <svg width="15" height="15" viewBox="0 0 18 18">
      <circle cx="8" cy="8" r="5.4" fill="none" stroke={sec(0.45)} strokeWidth="1.8" />
      <path d="M12 12l4 4" stroke={sec(0.45)} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  lock: (): ReactElement => (
    <svg width="13" height="13" viewBox="0 0 18 18">
      <path d="M4 8V6.5a5 5 0 0 1 10 0V8" fill="none" stroke={sec(0.55)} strokeWidth="1.6" />
      <rect x="3.5" y="8" width="11" height="7.5" rx="2" fill="none" stroke={sec(0.55)} strokeWidth="1.6" />
    </svg>
  ),
  /** Заливной замок для плашки «день закрыт»: контурный на мелком размере мылится. */
  lockFilled: (size = 17, color = '#fff'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      {/* Дужка отдельным путём: у строки «Замок» на главной открытый замок её поднимает. */}
      <path className="lk-shackle" d="M6.7 8.8V6.7a3.3 3.3 0 0 1 6.6 0v2.1" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
      <rect x="4.3" y="8.6" width="11.4" height="8.2" rx="2.6" fill={color} />
    </svg>
  ),
  /** Нет связи. Слэш идёт поверх дуг с подложкой цвета фона: без неё пересечения
      читаются как ещё одна дуга, и на крупном размере иконка мылится в пятно. */
  wifiOff: (size = 44, color = sec(0.34)): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <path d="M3.6 15.4a26 26 0 0 1 36.8 0" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10.4 22.6a16.4 16.4 0 0 1 23.2 0" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16.8 29.6a7.4 7.4 0 0 1 10.4 0" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="22" cy="36" r="2.2" fill={color} />
      <path d="M7 7l30 30" stroke="var(--bg)" strokeWidth="6.4" strokeLinecap="round" />
      <path d="M7 7l30 30" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  ),
  info: (): ReactElement => (
    <svg width="16" height="16" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="7" fill="none" stroke={sec(0.35)} strokeWidth="1.4" />
      <path d="M8 7v4M8 5h.01" stroke={sec(0.45)} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  warning: (size = 15, color = '#ff3b30'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 16 16">
      <path d="M8 1.6 15 14H1z" fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6v3.3M8 11.4h.01" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  archiveBox: (): ReactElement => (
    <svg width="16" height="16" viewBox="0 0 18 18">
      <rect x="2.5" y="3" width="13" height="4" rx="1.2" fill="none" stroke="#fff" strokeWidth="1.7" />
      <path d="M4 7v6.2A1.8 1.8 0 0 0 5.8 15h6.4a1.8 1.8 0 0 0 1.8-1.8V7M7.3 10h3.4" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  gear: (): ReactElement => (
    <svg width="17" height="17" viewBox="0 0 20 20">
      <path d="M4 6h5M13 6h3M4 14h3M11 14h5" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="11" cy="6" r="2" fill="none" stroke="#fff" strokeWidth="1.7" />
      <circle cx="9" cy="14" r="2" fill="none" stroke="#fff" strokeWidth="1.7" />
    </svg>
  ),
  bell: (): ReactElement => (
    <svg width="16" height="16" viewBox="0 0 18 18">
      <path d="M9 2.2a4.6 4.6 0 0 0-4.6 4.6c0 3.4-1.4 4.6-1.4 4.6h12s-1.4-1.2-1.4-4.6A4.6 4.6 0 0 0 9 2.2zM7.4 14.2a1.7 1.7 0 0 0 3.2 0" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  wifi: (): ReactElement => (
    <svg width="17" height="17" viewBox="0 0 20 20">
      <path d="M3 8.2a10 10 0 0 1 14 0M5.6 11a6.4 6.4 0 0 1 8.8 0M8.2 13.7a2.8 2.8 0 0 1 3.6 0" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="10" cy="16" r="1.2" fill="#fff" />
    </svg>
  ),
  eye: (): ReactElement => (
    <svg width="14" height="14" viewBox="0 0 20 20">
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="10" cy="10" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  ),
  minusCircle: (): ReactElement => (
    <svg width="22" height="22" viewBox="0 0 22 22">
      <circle cx="11" cy="11" r="9.5" fill="#ff3b30" />
      <path d="M6.8 11h8.4" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  calendarPlus: (size = 19, color = accent()): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 26 26">
      <rect x="3.5" y="5" width="19" height="17.5" rx="5" fill="none" stroke={color} strokeWidth="1.9" />
      <path d="M8.5 2.8v4M17.5 2.8v4M3.5 10h19" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M9.5 16.5h7M13 13v7" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  ),
  /** «Афиша» в углу афиши редактора ивента. */
  camera: (size = 15, color = '#fff'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <path
        d="M2.5 6.2a1.7 1.7 0 0 1 1.7-1.7h1.7l1.3-1.8h3.6l1.3 1.8h1.7a1.7 1.7 0 0 1 1.7 1.7v6.6a1.7 1.7 0 0 1-1.7 1.7H4.2a1.7 1.7 0 0 1-1.7-1.7z"
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="9.3" r="2.6" fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  ),
  /** «Переслать»: стрелка, как у пересылки сообщения в Telegram. */
  forward: (size = 19, color = accent()): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        d="M13.6 5.2l6.2 5.6-6.2 5.6v-3.2c-4.4 0-7.4 1.3-9.6 4.6.6-4.7 3.1-8.6 9.6-9.4z"
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  ),
  people: (): ReactElement => (
    <svg width="18" height="18" viewBox="0 0 20 20">
      <circle cx="7" cy="6.5" r="2.6" fill="none" stroke="#fff" strokeWidth="1.6" />
      <path d="M2.5 15.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13 5.2a2.4 2.4 0 0 1 0 4.6M14.5 15.5c0-2.2-1.2-3.6-3-4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  /** Человечек цветом текста: сколько человек придёт, на чипе дня. */
  person: (size: number): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 12 12">
      <circle cx="6" cy="3.6" r="2.3" fill="currentColor" />
      <path d="M1.6 11c0-2.5 2-4.1 4.4-4.1s4.4 1.6 4.4 4.1z" fill="currentColor" />
    </svg>
  ),
  personPlus: (color = accent()): ReactElement => (
    <svg width="19" height="19" viewBox="0 0 20 20">
      <circle cx="8" cy="6.3" r="2.8" fill="none" stroke={color} strokeWidth="1.7" />
      <path d="M2.8 16c0-2.6 2.2-4.3 5.2-4.3 0.9 0 1.8.2 2.5.5" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M15 11.5v5.2M12.4 14.1h5.2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  /** Передача визита: человек и стрелка «дальше» — свой пилл хоста и плашка передачи. */
  handoff: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx="6.4" cy="6.2" r="2.7" fill="none" stroke={color} strokeWidth="1.7" />
      <path d="M1.7 16c0-2.6 2.1-4.3 4.7-4.3 1 0 1.9.2 2.7.6" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M11.4 11.6h5.9M14.8 8.9l2.8 2.7-2.8 2.7" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  // Флажок «о госте есть заметка» в строке заявки — рисуется мелко, поэтому
  // внутри только две строки текста: три на 13px сливаются в пятно.
  note: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 16 16">
      <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.2" fill="none" stroke={color} strokeWidth="1.5" />
      <path d="M5.5 6.5h5M5.5 9.4h3.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  /** Повестка дня: список пунктов. Не `note`: та закреплена за заметкой о госте, а она резидентская. */
  agenda: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M7.2 4.6h7.6M7.2 9h7.6M7.2 13.4h4.8" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="3.7" cy="4.6" r="1.15" fill={color} />
      <circle cx="3.7" cy="9" r="1.15" fill={color} />
      <circle cx="3.7" cy="13.4" r="1.15" fill={color} />
    </svg>
  ),
  /** Рубль — раздел резидентских взносов. */
  rub: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M6.6 3.6h3.5a3.1 3.1 0 0 1 0 6.2H6.6V3.6zM6.6 3.6v10.8M4.4 12.2h6" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** Треугольник с восклицательным знаком — месяц просрочки. */
  warnTriangle: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 14 14">
      <path d="M7 1.9l5.4 9.3H1.6L7 1.9z" fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M7 5.6v2.4M7 9.9h.01" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  /** Восьмиугольник «стоп» — второй месяц просрочки, крайний срок. */
  stopSign: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 14 14">
      <path d="M4.9 1.4h4.2l3.5 3.5v4.2l-3.5 3.5H4.9L1.4 9.1V4.9L4.9 1.4z" fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M7 4.4v3M7 9.6h.01" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  /** Ценник — персональная ставка взноса. */
  tag: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M10.2 2.4H16a1.6 1.6 0 0 1 1.6 1.6v5.8a1.6 1.6 0 0 1-.5 1.1l-6 6a1.6 1.6 0 0 1-2.2 0l-5.4-5.4a1.6 1.6 0 0 1 0-2.2l6-6a1.6 1.6 0 0 1 1.1-.5z" fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="13.4" cy="6.6" r="1.3" fill={color} />
    </svg>
  ),
  /** Стрелка назад по дуге — снять отметку. */
  undo: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M4.5 9.5A5.8 5.8 0 1 1 10 16" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4.4 5.4v4.3h4.3" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** Лист со стрелкой вниз — выгрузка таблицы. */
  doc: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M4.5 2.6h5.2l4 4v9a1.4 1.4 0 0 1-1.4 1.4H4.5A1.4 1.4 0 0 1 3.1 15.6V4A1.4 1.4 0 0 1 4.5 2.6z" fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 8.2v4.4M7 10.8l2 1.9 2-1.9" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** Сервис «Робот»: голова бота с антенной. На плитке .row-icon, белым. */
  robot: (size = 18, color = '#fff'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4.5" y="8" width="15" height="11" rx="3.4" fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M12 8V5.1" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="4" r="1.15" fill={color} />
      <path d="M9.4 13v.7M14.6 13v.7" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <path d="M2.7 12.6v2.4M21.3 12.6v2.4" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  /** Сервис «Вики-бот»: лента/RSS. На плитке .row-icon, белым. */
  feed: (size = 18, color = '#fff'): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 18.5a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8z" fill={color} />
      <path d="M4.5 10.6a7 7 0 0 1 7 7" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M4.5 5.4a12.2 12.2 0 0 1 12.2 12.2" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  ),
  /** Запрет («заблокировать») — кружок с косой чертой. */
  ban: (size: number, color: string): ReactElement => (    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="7.2" fill="none" stroke={color} strokeWidth="1.7" />
      <path d="M5 5l10 10" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  /** Булавка на карте — метка адреса. */
  pin: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M10 18s6-6.1 6-10.2A6 6 0 004 7.8C4 11.9 10 18 10 18z" fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="10" cy="7.7" r="2.1" fill={color} />
    </svg>
  ),
  /** Две наложенные рамки — «скопировать». */
  copy: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 14 14">
      <rect x="4.5" y="1.5" width="8" height="8" rx="2" fill="none" stroke={color} strokeWidth="1.5" />
      <path d="M9.5 12.5h-6a2 2 0 01-2-2v-6" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  /** Стрелка наружу — «открыть во внешнем приложении». */
  external: (color = accent()): ReactElement => (
    <svg width="17" height="17" viewBox="0 0 18 18">
      <path d="M3 15L15 3M8 3h7v7" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** Сложенная карта: открыть адрес в картах. */
  map: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M7.2 3.4 2.8 5v11.6l4.4-1.6 5.6 1.6 4.4-1.6V3.4l-4.4 1.6z" fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M7.2 3.4V15M12.8 5v11.6" fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  ),
  /** Заливная булавка поверх карты — крупнее и с белой обводкой, чтобы читалась на тайлах. */
  mapPin: (): ReactElement => (
    <svg width="30" height="38" viewBox="0 0 30 38">
      <path d="M15 37c0-9 11-13.5 11-22A11 11 0 004 15c0 8.5 11 13 11 22z" fill={accent()} stroke="#fff" strokeWidth="2" />
      <circle cx="15" cy="14.5" r="4" fill="#fff" />
    </svg>
  ),
  /** Календарь — метка ивента. Цвет задаётся вызывающим: у ивентов он фиолетовый. */
  calendar: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <rect x="2.8" y="3.6" width="12.4" height="11.6" rx="2.6" fill="none" stroke={color} strokeWidth="1.7" />
      <path d="M2.8 7.4h12.4M6.2 1.8v3M11.8 1.8v3" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  sparkles: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M7.5 2.5c.5 3.2 1.8 4.5 5 5-3.2.5-4.5 1.8-5 5-.5-3.2-1.8-4.5-5-5 3.2-.5 4.5-1.8 5-5z" fill={color} stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M13.6 10.8c.25 1.6.9 2.25 2.5 2.5-1.6.25-2.25.9-2.5 2.5-.25-1.6-.9-2.25-2.5-2.5 1.6-.25 2.25-.9 2.5-2.5z" fill={color} stroke={color} strokeWidth="1" strokeLinejoin="round" />
    </svg>
  ),
  /** Облачко реплики — вход в чат спейса. */
  chat: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 18 18">
      <path d="M15.2 8.4c0 3.1-2.8 5.6-6.2 5.6-.8 0-1.6-.1-2.3-.4l-3.4 1.1 1.1-2.7A5.3 5.3 0 012.8 8.4C2.8 5.3 5.6 2.8 9 2.8s6.2 2.5 6.2 5.6z" fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  ),
  /** Крестик («закрыть заявку») — без кружка, чтобы не путался с `ban`. */
  xmark: (size: number, color: string, width?: number): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke={color} strokeWidth={width || 1.9} strokeLinecap="round" />
    </svg>
  ),
  /** Человек в круге: кабинет аккаунта спейса в Authentik. */
  account: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="7.6" fill="none" stroke={color} strokeWidth="1.6" />
      <circle cx="10" cy="8.2" r="2.6" fill="none" stroke={color} strokeWidth="1.6" />
      <path d="M5.2 15.6c.9-1.9 2.7-3 4.8-3s3.9 1.1 4.8 3" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  key: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx="6.4" cy="10" r="3.4" fill="none" stroke={color} strokeWidth="1.8" />
      <path d="M9.8 10h7.6M14.4 10v2.8M17.4 10v2.2" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  /** Дверь подъезда: строка домофона. */
  door: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M5 17.2V4.1c0-.7.6-1.3 1.3-1.3h7.4c.7 0 1.3.6 1.3 1.3v13.1M3 17.2h14" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="10.4" r="1.1" fill={color} />
    </svg>
  ),
  /** Перечёркнутый глаз, «невидимка». Черта идёт поверх подложки цвета плашки. */
  eyeOff: (size: number, color: string, plate: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="10" cy="10" r="2.4" fill="none" stroke={color} strokeWidth="1.7" />
      <path d="M3.5 3.5l13 13" stroke={plate} strokeWidth="4" strokeLinecap="round" />
      <path d="M3.5 3.5l13 13" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  /** Стрелки вверх-вниз у всплывающего меню iOS. */
  updown: (): ReactElement => (
    <svg width="10" height="16" viewBox="0 0 10 16">
      <path d="M2 6l3-3 3 3M2 10l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** Ручка перестановки, как у папок в настройках Telegram. */
  grip: (): ReactElement => (
    <svg width="18" height="12" viewBox="0 0 18 12">
      <path d="M2 1.5h14M2 6h14M2 10.5h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  /** Индикатор подключения из настроек iOS. */
  spinner: (size: number): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M10 2.2v3.6" />
        <path d="M15.5 4.5l-2.5 2.5" opacity=".87" />
        <path d="M17.8 10h-3.6" opacity=".74" />
        <path d="M15.5 15.5L13 13" opacity=".61" />
        <path d="M10 17.8v-3.6" opacity=".48" />
        <path d="M4.5 15.5L7 13" opacity=".36" />
        <path d="M2.2 10h3.6" opacity=".25" />
        <path d="M4.5 4.5L7 7" opacity=".16" />
      </g>
    </svg>
  ),
  /** Сила сигнала Wi-Fi в строке сети. */
  wifiFull: (): ReactElement => (
    <svg width="17" height="14" viewBox="0 -1.5 18 14.5">
      <path d="M9 12.6l2.6-2.9a3.7 3.7 0 0 0-5.2 0zM4.4 7.5a6.6 6.6 0 0 1 9.2 0l1.7-1.9a9.2 9.2 0 0 0-12.6 0zM.7 3.3a12.2 12.2 0 0 1 16.6 0L18 2.5A13.4 13.4 0 0 0 0 2.5z" fill="currentColor" />
    </svg>
  ),
  /** Замок защищённой сети. */
  lockSmall: (): ReactElement => (
    <svg width="11" height="13" viewBox="0 0 14 16">
      <rect x="1.5" y="6.5" width="11" height="8" rx="2" fill="currentColor" />
      <path d="M4 6.8V4.9a3 3 0 0 1 6 0v1.9" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  ),
  /** «i» в кружке: кнопка подробностей сети в iOS. */
  infoCircle: (size: number): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="10" cy="6.2" r="1.05" fill="currentColor" />
    </svg>
  ),
  /** Самолётик Telegram крупно: кнопка «Telegram» в шапке профиля открывает человека там. */
  telegram: (size: number, color: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        d="M3.4 11.2 19.6 4.6c.8-.3 1.5.2 1.3 1.3l-2.8 13c-.2.9-.8 1.1-1.5.7l-4.2-3.1-2 2c-.2.2-.4.4-.9.4l.3-4.3 7.8-7c.3-.3-.1-.5-.5-.2l-9.6 6-4.1-1.3c-.9-.3-.9-.9.2-1.3z"
        fill={color}
      />
    </svg>
  ),
  /** Бумажный самолётик Telegram на значке уведомления. */
  plane: (): ReactElement => (
    <svg width="9" height="9" viewBox="0 0 12 12">
      <path d="M1.2 5.6l8.9-3.5c.4-.2.8.2.7.6L9.3 9.9c-.1.4-.6.6-.9.3L6.2 8.5 5 9.7c-.2.2-.5.1-.5-.2V7.8l3.8-3.6-4.7 2.9L1.3 6.4c-.4-.2-.4-.7-.1-.8z" fill="#fff" />
    </svg>
  ),
  /** Две галочки «прочитано» у исходящего сообщения. */
  ticks: (): ReactElement => (
    <svg width="15" height="10" viewBox="0 0 18 12">
      <path d="M1.5 6.5l3 3 6-7M7.5 9.5l.5.5 6.5-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  pencil: (): ReactElement => (
    <svg width="17" height="17" viewBox="0 0 20 20">
      <path d="M13.5 3.5l3 3L7 16l-3.5.5L4 13z" fill="none" stroke={accent()} strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  ),
  github: (size = 13, color?: string): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 16 16">
      <path
        fill={color || sec(0.5)}
        fillRule="evenodd"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  ),
}
