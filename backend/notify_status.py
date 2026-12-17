"""Helper CLI para notificar por correo (o generar mailto) al aprobar o rechazar una vacante Vakania."""
import argparse
import json
import os
import urllib.parse
import urllib.request


def build_message(args):
    direct_url = f"https://vakania.com/?id={urllib.parse.quote(args.job_id)}" if args.job_id else "https://vakania.com/"
    channel = (args.apply_channel or args.to).replace("mailto:", "").split("?")[0]

    if args.mode == "approved":
        subject = f"Pago aprobado y vacante publicada en Vakania ({args.ref}) — {args.title}"
        text_body = "\n".join([
            f"Hola equipo de {args.company}:",
            "",
            "Confirmamos que tu pago fue aprobado y tu vacante ya está publicada y visible en Vakania.",
            "",
            "DETALLE DEL PLAN CONTRATADO:",
            f"- Código de referencia: {args.ref}",
            f"- Cargo: {args.title}",
            f"- Plan: {args.plan}",
            f"- Fecha de inicio: {args.start}",
            f"- Fecha de fin / cierre: {args.end}",
            f"- Enlace directo a tu vacante: {direct_url}",
            "",
            "¿CÓMO FUNCIONA AHORA?",
            f"Los postulantes enviarán sus CVs directamente al canal que registraste: {channel}. Nosotros no intermediamos ni retenemos currículums.",
            "",
            "Gracias por publicar en Vakania · Bolsa de Empleos en Perú",
            "https://vakania.com/ | contacto@vakania.com",
        ])
        html_body = f"""
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #dce4ef;border-radius:14px;overflow:hidden;background:#ffffff;">
          <div style="background:#0b6b5c;color:#ffffff;padding:20px 24px;">
            <h2 style="margin:0;font-size:18px;">Vacante aprobada y publicada ({args.ref})</h2>
            <p style="margin:6px 0 0;font-size:13px;color:#d1fae5;">Plan {args.plan} · Vigencia del {args.start} al {args.end}</p>
          </div>
          <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
            <p>Hola equipo de <strong>{args.company}</strong>,</p>
            <p>Confirmamos que tu abono fue verificado y tu aviso <strong>{args.title}</strong> ya se encuentra activo en Vakania.</p>
            <div style="background:#f6f8fb;border:1px solid #dce4ef;border-radius:10px;padding:12px 14px;margin:14px 0;">
              <p style="margin:4px 0;"><strong>Plan contratado:</strong> {args.plan}</p>
              <p style="margin:4px 0;"><strong>Fecha de inicio:</strong> {args.start}</p>
              <p style="margin:4px 0;"><strong>Fecha de fin / cierre:</strong> {args.end}</p>
              <p style="margin:4px 0;"><strong>Canal de postulación (CVs):</strong> {channel}</p>
            </div>
            <div style="text-align:center;margin:20px 0;">
              <a href="{direct_url}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
                Ver tu vacante publicada en Vakania →
              </a>
            </div>
            <p style="font-size:12px;color:#354766;">
              <strong>¿Cómo funciona?</strong> Los postulantes revisan tu aviso y envían su CV directamente a <strong>{channel}</strong> sin intermediarios ni comisiones.
            </p>
            <p style="font-size:12px;color:#60708c;">Consultas: contacto@vakania.com · https://vakania.com/</p>
          </div>
        </div>
        """
        return subject, text_body, html_body

    subject = f"Error en verificación de pago Yape ({args.ref}) — Vakania"
    resume = args.resume_url or "https://vakania.com/"
    text_body = "\n".join([
        f"Hola equipo de {args.company}:",
        "",
        f"Revisamos la constancia enviada para \"{args.title}\" (código {args.ref}), pero no pudimos confirmar el ingreso en nuestra cuenta Yape.",
        "",
        "Por favor verifica:",
        "1. Que el abono se haya concretado al titular Michel E. Rodriguez V.",
        "2. Que la captura adjunta muestre de forma clara monto, fecha y número de operación.",
        "",
        f"Puedes volver a subir tu comprobante correcto aquí:\n{resume}",
        "",
        "Equipo Vakania · contacto@vakania.com",
    ])
    html_body = f"""
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #fecaca;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#b91c1c;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Error al verificar tu pago Yape ({args.ref})</h2>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
        <p>Hola equipo de <strong>{args.company}</strong>,</p>
        <p>No pudimos confirmar el abono reportado para la vacante <strong>{args.title}</strong> (código <strong>{args.ref}</strong>).</p>
        <p>Por favor revisa tu transferencia al titular <strong>Michel E. Rodriguez V.</strong> y vuelve a subir tu constancia real desde este enlace:</p>
        <div style="text-align:center;margin:18px 0;">
          <a href="{resume}" style="display:inline-block;background:#102a4c;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;">
            Volver a subir comprobante ({args.ref}) →
          </a>
        </div>
        <p style="font-size:12px;color:#60708c;">Si consideras que hubo un error bancario, responde a contacto@vakania.com.</p>
      </div>
    </div>
    """
    return subject, text_body, html_body


def main():
    parser = argparse.ArgumentParser(description="Notificar estado de publicación Vakania")
    parser.add_argument("--mode", choices=["approved", "payment_error"], required=True)
    parser.add_argument("--to", required=True)
    parser.add_argument("--ref", required=True)
    parser.add_argument("--company", required=True)
    parser.add_argument("--title", required=True)
    parser.add_argument("--plan", default="Básica (S/5)")
    parser.add_argument("--start", default="")
    parser.add_argument("--end", default="")
    parser.add_argument("--job-id", default="")
    parser.add_argument("--apply-channel", default="")
    parser.add_argument("--resume-url", default="")
    parser.add_argument("--send", action="store_true", help="Enviar vía Brevo usando BREVO_API_KEY")
    args = parser.parse_args()

    subject, text_body, html_body = build_message(args)
    api_key = os.environ.get("BREVO_API_KEY", "").strip()

    if args.send and api_key:
        payload = json.dumps({
            "sender": {"name": "Vakania", "email": "contacto@vakania.com"},
            "to": [{"email": args.to, "name": args.company}],
            "replyTo": {"email": "contacto@vakania.com", "name": "Vakania"},
            "subject": subject,
            "htmlContent": html_body,
            "textContent": text_body,
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://api.brevo.com/v3/smtp/email",
            data=payload,
            headers={"accept": "application/json", "api-key": api_key, "content-type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            print("SENT", resp.status, resp.read().decode("utf-8"))
        return

    print("SUBJECT:", subject)
    print("\n--- BODY ---\n" + text_body)
    mailto = f"mailto:{args.to}?subject={urllib.parse.quote(subject)}&body={urllib.parse.quote(text_body)}"
    print("\n--- MAILTO ---\n" + mailto)


if __name__ == "__main__":
    main()
