// Разметка сцен знакомства (screens/Onboarding.tsx). Движение считает
// src/onboarding.ts по классам отсюда; здесь только конечный кадр. Сцены -
// иллюстрации, смысл шага несёт текст под ними, поэтому для скринридера они скрыты.

import { tr } from '../i18n'
import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { nb } from '../format'
import { icons } from '../icons'
import { clamp, mix, reducedMotion } from '../motion'
import { tg } from '../telegram'
import type { User } from '../types'
import { XText } from './Flip'
import { Avatar } from './people'

/** Круглая аватарка бота: своего фото у бота в миниаппе нет, как и у канала. */
const BotAvatar = ({ name, size }: { name: string; size: number }) => (
  <span className="ob-bot-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
    {(name.trim().charAt(0) || 'E').toUpperCase()}
  </span>
)

/** Счётчик на доске: число перещёлкивается на единицу, когда вы встаёте в список. */
const Counter = ({ from }: { from: number }) => (
  <span className="ob-cnt">
    <span className="ob-cnt-in">
      <i>{from}</i>
      <i>{from + 1}</i>
    </span>
  </span>
)

/** Строки «• @ник» доски: не больше двух, иначе пузырь не влезает в сцену. */
const NickLines = ({ nicks }: { nicks: string[] }) => (
  <>
    {nicks.slice(0, 2).map((nick) => (
      <Fragment key={nick}>
        <br />• <a>@{nick}</a>
      </Fragment>
    ))}
  </>
)

export type BoardData = {
  /** Кто внутри с ником. */
  nicks: string[]
  /** Сколько внутри всего, вместе с отметками «без ника». */
  total: number
  /** Ваш ник. null: ника нет, на доске вы будете только в счётчике. */
  me: string | null
  time: string
}

export type HivePeople = { people: User[]; me: User }

export function CoverScene({ people, me }: HivePeople) {
  return (
    <div className="ob-hive">
      {people.map((p, i) => (
        <span key={p.userId} className="ob-cell" data-i={i}>
          <Avatar user={p} />
        </span>
      ))}
      <span className="ob-cell ob-you">
        <Avatar user={me} />
      </span>
      <span className="ob-you-tag">{tr('Вы', 'You')}</span>
      {[0, 1].map((slot) => (
        <span key={slot} className="ob-tip">
          <b className="ob-tip-name" />
          <span className="ob-tip-nick" />
          <span className="ob-tip-on" hidden>
            {tr('в спейсе', 'at the space')}
          </span>
        </span>
      ))}
    </div>
  )
}

/**
 * Штрихкод карты: полосы и просветы разной толщины из ГПСЧ, засеянного userId, -
 * у человека он всегда один и тот же. Ширину полосы делят пропорционально.
 */
function Barcode({ seed }: { seed: number }) {
  let a = Math.abs(seed) | 0 || 1
  const next = (): number => {
    // mulberry32: короткий детерминированный ГПСЧ
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const bars = Array.from({ length: 46 }, (_, i) => [
    <i key={`b${i}`} style={{ flex: `${1 + Math.floor(next() * 3)} 0 0` }} />,
    <span key={`g${i}`} style={{ flex: `${1 + Math.floor(next() * 2)} 0 0` }} />,
  ]).flat()
  return <div className="ob-pass-bars">{bars}</div>
}

/** Наклон телефона, при котором блик доходит до края карты: 15° в радианах. */
const TILT_RANGE = 0.26

/**
 * Карта наклоняется за рукой, и блик идёт за ней: телефон наклоняют, на компьютере его
 * ведёт курсор. Наклон считается от позы на старте, а не от вертикали: карту держат
 * как удобно. Датчик работает, только пока карта на экране, между его отсчётами
 * (20 Гц) значение сглаживается в каждом кадре.
 */
function useCardTilt(ref: RefObject<HTMLDivElement | null>, active: boolean): void {
  useEffect(() => {
    const el = ref.current
    if (!el || !active || reducedMotion()) return
    const target = { x: 0, y: 0 }
    const cur = { x: 0, y: 0 }
    let raf = 0
    const draw = (): void => {
      cur.x = mix(cur.x, target.x, 0.16)
      cur.y = mix(cur.y, target.y, 0.16)
      el.style.setProperty('--tilt-x', cur.x.toFixed(3))
      el.style.setProperty('--tilt-y', cur.y.toFixed(3))
      el.style.setProperty('--tilt-on', Math.min(1, Math.hypot(cur.x, cur.y) * 1.6).toFixed(3))
      raf = Math.abs(cur.x - target.x) + Math.abs(cur.y - target.y) > 0.002 ? requestAnimationFrame(draw) : 0
    }
    const kick = (): void => {
      if (!raf) raf = requestAnimationFrame(draw)
    }

    const onMove = (e: PointerEvent): void => {
      const b = el.getBoundingClientRect()
      target.x = clamp(((e.clientX - b.left) / b.width) * 2 - 1, -1, 1)
      target.y = clamp(((e.clientY - b.top) / b.height) * 2 - 1, -1, 1)
      kick()
    }
    const onLeave = (): void => {
      target.x = 0
      target.y = 0
      kick()
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)

    const dor = tg?.DeviceOrientation
    const sensor = Boolean(dor && tg?.isVersionAtLeast?.('8.0'))
    let base: { b: number; g: number } | null = null
    const onOrient = (): void => {
      const b = dor?.beta
      const g = dor?.gamma
      if (b == null || g == null) return
      if (!base) base = { b, g }
      target.x = clamp((g - base.g) / TILT_RANGE, -1, 1)
      target.y = clamp((b - base.b) / TILT_RANGE, -1, 1)
      kick()
    }
    if (sensor) {
      try {
        tg!.onEvent('deviceOrientationChanged', onOrient)
        dor!.start({ refresh_rate: 50 })
      } catch {
        /* клиент без датчика: остаётся курсор */
      }
    }
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      if (sensor) {
        try {
          tg!.offEvent?.('deviceOrientationChanged', onOrient)
          dor!.stop()
        } catch {
          /* старый клиент */
        }
      }
      cancelAnimationFrame(raf)
      el.style.removeProperty('--tilt-x')
      el.style.removeProperty('--tilt-y')
      el.style.removeProperty('--tilt-on')
    }
  }, [active])
}

/**
 * Карта резидента в духе карты Endpoint: логотип, имя крупно, номер, служебные
 * строки моноширинным и штрихкод. Номер - сколько резидентов вместе с вами.
 */
export function DoneScene({
  me,
  number,
  since,
  active = false,
}: {
  me: User
  number: number | null
  since: string | null
  /** Шаг открыт: только тогда карта следует за наклоном и держит датчик. */
  active?: boolean
}) {
  const code = `EPT-${String(number ?? 0).padStart(3, '0')}-${String(Math.abs(me.userId)).padStart(10, '0')}`
  const posRef = useRef<HTMLDivElement>(null)
  useCardTilt(posRef, active)
  return (
    <div className="ob-pass-stage" aria-hidden="true">
      <div className="ob-pass-pos" ref={posRef}>
        <div className="ob-pass">
          <div className="ob-pass-logo">EPT</div>
          <div className="ob-pass-name">{me.name}</div>
          {number ? <div className="ob-pass-num">#{number}</div> : null}
          <div className="ob-pass-meta">
            {me.username ? (
              <>
                <b>URI</b>
                <span>t.me/{me.username}</span>
              </>
            ) : null}
            <b>ID</b>
            <span>{me.userId}</span>
            {since ? (
              <>
                <b>SINCE</b>
                <span>{since}</span>
              </>
            ) : null}
          </div>
          <div className="ob-pass-foot">
            <div className="ob-pass-code">{code}</div>
            <Barcode seed={me.userId} />
          </div>
          <span className="ob-pass-sheen" />
          <span className="ob-pass-glint" />
        </div>
      </div>
    </div>
  )
}

export function PresenceScene({ board, botName, dayLabel }: { board: BoardData; botName: string; dayLabel: string }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-board">
        <div className="ob-bubble ob-lift">
          <div className="ob-b-name">{botName}</div>
          <p>
            🚪 <b>{dayLabel}{tr(' (сегодня)', ' (today)')}</b>{tr(' в спейсе', ' at the space')}
          </p>
          <p>
            <b>
              {tr('Сейчас в спейсе [', 'At the space now [')}<Counter from={board.total} />]:
            </b>
            <NickLines nicks={board.nicks} />
            {board.me ? (
              <span className="ob-me-line">
                <span className="ob-me">
                  • <a>@{board.me}</a>
                </span>
              </span>
            ) : null}
            <span className="ob-b-meta">{board.time}</span>
          </p>
        </div>
        <div className="ob-kb">
          <span>{tr('🚪 Хочу прийти', '🚪 Request a visit')}</span>
        </div>
      </div>
    </div>
  )
}

export function MacScene({ board }: { board: BoardData }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-wifi">
        <div className="ob-wf-row">
          <span className="ob-wf-title">Wi-Fi</span>
          <span className="ob-mini-switch" />
        </div>
        <div className="ob-wf-row">
          <span className="ob-wf-state">
            <span className="ob-spin">{icons.spinner(18)}</span>
            <span className="ob-wf-check">{icons.check(18, 'currentColor', 2.2)}</span>
          </span>
          <span className="ob-wf-name">Endpoint</span>
          <span className="ob-wf-icons">
            {icons.lockSmall()}
            {icons.wifiFull()}
            <span className="ob-wf-info">{icons.infoCircle(21)}</span>
          </span>
        </div>
      </div>
      <div className="ob-mac-board ob-bubble ob-lift">
        <p>
          <b>
            {tr('Сейчас в спейсе [', 'At the space now [')}<Counter from={board.total} />]:
          </b>
          <NickLines nicks={board.nicks} />
          {board.me ? (
            <span className="ob-me-line">
              <span className="ob-me">
                • <a>@{board.me}</a>
                <span className="ob-via">Wi-Fi</span>
              </span>
            </span>
          ) : null}
          <span className="ob-b-meta">{board.time}</span>
        </p>
      </div>
    </div>
  )
}

export type Banner = { key: string; time: string; text: string; off: boolean }

/** `flow` - текст меняется своим выбором (превью в настройках) и перетекает, как подпись. */
export function Notification({ botName, time, text, className, flow = false }: { botName: string; time: string; text: string; className: string; flow?: boolean }) {
  return (
    <div className={className}>
      <span className="ob-nb-av">
        <BotAvatar name={botName} size={38} />
        <span className="ob-tg-badge">{icons.plane()}</span>
      </span>
      <span className="ob-nb-body">
        <span className="ob-nb-top">
          {botName}
          <span className="ob-nb-time">{time}</span>
        </span>
        {flow ? <XText text={text} layer="ob-nb-msg" /> : <span className="ob-nb-msg">{text}</span>}
      </span>
    </div>
  )
}

export function NotifyScene({ banners, botName }: { banners: Banner[]; botName: string }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-nbs">
        {banners.map((b) => (
          <Notification key={b.key} botName={botName} time={b.time} text={b.text} className={'ob-nb' + (b.off ? ' off' : '')} />
        ))}
      </div>
    </div>
  )
}

export function GuestsScene({ botName }: { botName: string }) {
  return (
    <>
      <div className="ob-door" aria-hidden="true" />
      <div className="ob-scene" aria-hidden="true">
        <Notification botName={botName} time={tr('сейчас', 'now')} text={nb(tr('🚪 Настя у двери - визит к 20:00.', '🚪 Nastya is at the door for the 20:00 visit.'))} className="ob-nb ob-door-nb" />
      </div>
    </>
  )
}

export type EventCardData = {
  title: string
  /** «сб 27.09, 16:00»: подпись на афише. */
  short: string
  /** «Сб, 27 сентября к 16:00». */
  when: string
  desc: string
  /** Афиша настоящего ивента. null: рисованная. */
  photo: string | null
}

/** Афиша: настоящая, если есть, поверх рисованной; та остаётся, пока фото не приехало. */
function Poster({ ev, className, children }: { ev: EventCardData; className: string; children: ReactNode }) {
  const [ok, setOk] = useState(false)
  return (
    <div className={className}>
      {children}
      {ev.photo ? (
        <img
          className={'ob-poster-photo' + (ok ? ' loaded' : '')}
          src={ev.photo}
          alt=""
          onLoad={() => setOk(true)}
          onError={() => setOk(false)}
        />
      ) : null}
    </div>
  )
}

export function EventsScene({ ev }: { ev: EventCardData }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-post ob-bubble ob-lift">
        <div className="ob-post-head">
          <BotAvatar name="Endpoint" size={28} />
          <span className="ob-post-ch">
            <b>Endpoint</b>
            <span>{tr('пост в канале', 'channel post')}</span>
          </span>
        </div>
        <Poster ev={ev} className="ob-poster">
          <b>{ev.title}</b>
          <span>{ev.short}</span>
        </Poster>
        {ev.desc ? <div className="ob-post-cap">{ev.desc}</div> : null}
      </div>
      <div className="ob-ev">
        <Poster ev={ev} className="ob-ev-thumb">
          <b>{ev.title}</b>
        </Poster>
        <div className="ob-ev-body">
          <div className="ob-ev-top">
            <span className="ob-ev-kicker">{tr('Ивент', 'Event')}</span>
            <span className="ob-ev-from">{tr('из поста', 'from a post')}</span>
          </div>
          <div className="ob-ev-title">{ev.title}</div>
          <div className="ob-ev-meta">{ev.when}</div>
          {ev.desc ? <div className="ob-ev-desc">{ev.desc}</div> : null}
        </div>
      </div>
    </div>
  )
}

export function DuesScene({ label, amount, sub }: { label: string; amount: string; sub: string }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-pay">
        <div className="ob-pay-top">
          <span className="ob-pay-label">{label}</span>
          <span className="ob-pay-tags">
            <span className="ob-tag warn" data-st="0">
              {tr('Не внесён', 'Unpaid')}
            </span>
            <span className="ob-tag gray" data-st="1">
              {tr('Ждёт сверки', 'Awaiting verification')}
            </span>
            <span className="ob-tag green" data-st="2">
              {tr('Внесён', 'Paid')}
            </span>
          </span>
        </div>
        <div className="ob-pay-sum">{amount}</div>
        <div className="ob-pay-sub">{sub}</div>
        <div className="ob-pay-act">
          <span className="ob-pay-btn" data-st="0">
            {tr('Я внёс', "I've paid")}
          </span>
          <span className="ob-pay-line" data-st="1">
            {icons.clock(16, 'currentColor')}
            {tr('Отметка ушла на сверку', 'Payment reported for verification')}
          </span>
          <span className="ob-pay-line ok" data-st="2">
            {icons.check(15, 'currentColor', 2.2)}
            {tr('Сверено с выпиской', 'Verified against the bank statement')}
          </span>
        </div>
      </div>
    </div>
  )
}

/** Страница входа Authentik: адрес, поле логина и кнопка Telegram, которая проходит путь входа. */
export function AccountScene({ host }: { host: string }) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-auth">
        {host ? (
          <div className="ob-auth-url">
            {icons.lockSmall()}
            <span>{host}</span>
          </div>
        ) : null}
        <div className="ob-auth-label">{tr('Логин или почта', 'Username or email')}</div>
        <div className="ob-auth-field" />
        <div className="ob-pay-act">
          {/* Подпись кнопки Authentik не переводит: на русской странице она та же. */}
          <span className="ob-pay-btn" data-st="0">
            Continue with Telegram
          </span>
          <span className="ob-pay-line" data-st="1">
            {icons.telegram(17, 'currentColor')}
            {tr('Подтвердите вход в Telegram', 'Confirm in Telegram')}
          </span>
          <span className="ob-pay-line ok" data-st="2">
            {icons.check(15, 'currentColor', 2.2)}
            {tr('Вы в вики', "You're in the wiki")}
          </span>
        </div>
      </div>
    </div>
  )
}

/** Модель на столе принтера: превью gcode, как его присылает /printer. */
const PrinterModel = () => (
  <svg width="120" height="84" viewBox="0 0 120 84">
    <path d="M60 16L96 34 60 52 24 34z" fill="#ffb340" />
    <path d="M24 34L60 52v18L24 52z" fill="#e08600" />
    <path d="M96 34L60 52v18l36-18z" fill="#b86a00" />
    <ellipse cx="60" cy="33" rx="9" ry="4.6" fill="#8a4f00" />
  </svg>
)

export function BotScene({
  printer,
  time,
  finish,
  board,
}: {
  printer: boolean
  time: string
  /** Во сколько закончит печать в примере. */
  finish: string
  board: BoardData
}) {
  return (
    <div className="ob-scene" aria-hidden="true">
      <div className="ob-chat">
        <div className="ob-bubble out">
          <span className="ob-cmd">{printer ? '/printer' : '/inside'}</span>
          <span className="ob-b-meta">
            {time} {icons.ticks()}
          </span>
        </div>
        <div className="ob-inbox">
          <div className="ob-typing">
            <i />
            <i />
            <i />
          </div>
          {printer ? (
            <div className="ob-bubble ob-media ob-reply">
              <div className="ob-thumb">
                <PrinterModel />
              </div>
              <div className="ob-media-cap">
                🖨 <b>{tr('Статус принтера:', 'Printer status:')}</b>{tr(' печатает', ' printing')}
                <br />
                {tr('Прогресс: 64%', 'Progress: 64%')}
                <br />
                {tr('Осталось ~1 ч 20 мин · закончит в ', 'About 1 h 20 min left · finishes at ')}{finish}
                <span className="ob-b-meta">{time}</span>
              </div>
            </div>
          ) : (
            <div className="ob-bubble ob-reply">
              <p>
                {tr(`Внутри [${board.total}], отметились [${board.nicks.length}]:`, `Inside [${board.total}], checked in [${board.nicks.length}]:`)}
                {board.nicks.slice(0, 3).map((nick) => (
                  <Fragment key={nick}>
                    <br />
                    <a>@{nick}</a>
                  </Fragment>
                ))}
                <span className="ob-b-meta">{time}</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
