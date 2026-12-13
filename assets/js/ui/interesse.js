/**
 * Interesseskjemaet.
 *
 * Så lenge `BUTIKK.modus` er 'interesse', tar siden ikke imot bestillinger.
 * Knappen i prislinjen åpner i stedet en dialog der kunden legger igjen
 * e-postadressen sin. Esken de har satt sammen følger med, slik at hver
 * påmelding også er et datapunkt om hvilke husstander og spor folk faktisk
 * velger – det prisstrategien trenger før vi binder oss.
 *
 * Sending: har `BUTIKK.interesse.endepunkt` en verdi, går skjemaet dit som
 * JSON (Formspree og de fleste skjematjenester tar imot det). Er det tomt,
 * åpnes e-postprogrammet med alt ferdig utfylt. Ingen av veiene krever at
 * kunden lager konto eller oppgir mer enn e-post.
 */

import { BUTIKK, kr } from '../config.js'
import { referanse } from '../konfigurator.js'

const $ = (sel, rot = document) => rot.querySelector(sel)

export function erInteressemodus() {
  return BUTIKK.modus !== 'salg'
}

/**
 * @param {() => object} hentPakke  gir gjeldende pakke fra byggeren
 */
export function startInteresse(hentPakke) {
  const dialog = $('#interessedialog')
  const skjema = $('#interesseskjema')
  const knapp = $('#legg-i-kurv')
  if (!dialog || !skjema || !knapp) return

  const oppsummering = $('[data-interesse-esken]', dialog)
  const feil = $('[data-interesse-feil]', dialog)
  const takk = $('[data-interesse-takk]', dialog)
  const send = $('button[type="submit"]', skjema)

  const pris = (p) => (p.abonnement ? p.sumMedAbonnement : p.sum)

  function apne() {
    const pakke = hentPakke()
    oppsummering.textContent = `${referanse(pakke)} · ${kr(pris(pakke))}`
    feil.hidden = true
    if (!takk.hidden) {
      // Etter en vellykket sending: start på nytt hvis de åpner igjen.
      takk.hidden = true
      skjema.hidden = false
      skjema.reset()
    }
    dialog.showModal()
    $('#interesse-epost', skjema)?.focus()
  }

  knapp.addEventListener('click', apne)
  for (const el of document.querySelectorAll('[data-apne-interesse]')) {
    el.addEventListener('click', (e) => {
      e.preventDefault()
      apne()
    })
  }
  $('[data-lukk-interesse]', dialog)?.addEventListener('click', () => dialog.close())
  $('[data-lukk-takk]', dialog)?.addEventListener('click', () => dialog.close())

  skjema.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!skjema.reportValidity()) return

    // Honningkrukke: et skjult felt mennesker ikke fyller ut.
    if ($('[name="_gotcha"]', skjema)?.value) return

    const pakke = hentPakke()
    const data = new FormData(skjema)
    const innsending = {
      epost: String(data.get('epost') || '').trim(),
      postnummer: String(data.get('postnummer') || '').trim(),
      kommentar: String(data.get('kommentar') || '').trim(),
      esken: referanse(pakke),
      pris: Math.round(pris(pakke)),
      husstand: pakke.valg.husstand,
      matniva: pakke.valg.matniva,
      modus: pakke.valg.modus,
      eskeType: pakke.valg.eskeType ?? null,
      pafyll: pakke.valg.abonnement ?? null,
      tidspunkt: new Date().toISOString(),
    }

    const { endepunkt } = BUTIKK.interesse
    if (!endepunkt) {
      window.location.href = epostlenke(innsending)
      visTakk(true)
      return
    }

    send.disabled = true
    const tekst = send.textContent
    send.textContent = 'Sender …'
    try {
      const svar = await fetch(endepunkt, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...innsending, _subject: BUTIKK.interesse.emne }),
      })
      if (!svar.ok) throw new Error(`HTTP ${svar.status}`)
      visTakk(false)
    } catch (err) {
      console.error('[nodboks] Interesseskjemaet feilet', err)
      feil.hidden = false
      $('a', feil).href = epostlenke(innsending)
    } finally {
      send.disabled = false
      send.textContent = tekst
    }
  })

  function visTakk(viaEpost) {
    skjema.hidden = true
    takk.hidden = false
    $('[data-takk-epost]', takk).hidden = !viaEpost
    $('[data-takk-sendt]', takk).hidden = viaEpost
    $('[data-lukk-takk]', takk)?.focus()
  }
}

function epostlenke(i) {
  const { voksne, barn, kjaeledyr } = i.husstand
  const linjer = [
    'Hei! Gi meg beskjed når Nødboks åpner.',
    '',
    `Esken jeg satte sammen: ${i.esken}`,
    `Pris i byggeren: ${kr(i.pris)}`,
    `Husstand: ${voksne} voksne, ${barn} barn, ${kjaeledyr} kjæledyr`,
    i.postnummer ? `Postnummer: ${i.postnummer}` : null,
    i.kommentar ? `\n${i.kommentar}` : null,
  ].filter((l) => l !== null)
  return (
    `mailto:${BUTIKK.interesse.mottaker}` +
    `?subject=${encodeURIComponent(BUTIKK.interesse.emne)}` +
    `&body=${encodeURIComponent(linjer.join('\n'))}`
  )
}
