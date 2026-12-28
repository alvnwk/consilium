# Envoie les alertes en attente par la boîte de l'association. Lancé par GitHub Actions.
# N'écrit jamais d'adresse dans le journal : il est public.
import json, os, re, smtplib, ssl, urllib.request
from email.message import EmailMessage

token, password = os.environ.get('NOTIFY_TOKEN'), os.environ.get('SMTP_PASSWORD')
if not token or not password:
    print('Alertes non configurées (secrets NOTIFY_TOKEN et SMTP_PASSWORD).')
    raise SystemExit(0)

config = open('docs/config.js', encoding='utf-8').read()
url = re.search(r'https://[a-z0-9]+\.supabase\.co', config).group(0)
key = re.search(r'sb_publishable_[A-Za-z0-9_-]+', config).group(0)
sender = 'contact@escld.eu'

# On se connecte à la messagerie avant de retirer les alertes de la file, pour ne pas les perdre.
with smtplib.SMTP_SSL('ssl0.ovh.net', 465, context=ssl.create_default_context(), timeout=30) as smtp:
    smtp.login(sender, password)
    request = urllib.request.Request(f'{url}/rest/v1/rpc/asm_outbox_take', data=json.dumps({'p_token': token}).encode(),
                                     headers={'apikey': key, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=30) as response:
        alerts = json.load(response)
    failed = 0
    for alert in alerts:
        if not alert['email']:
            continue
        message = EmailMessage()
        message['From'] = f'Consilium ESCLD <{sender}>'
        message['To'] = alert['email']
        message['Subject'] = alert['subject'].replace('\n', ' ').replace('\r', ' ')
        message.set_content(f"{alert['subject']}\n\nhttps://consilium.escld.eu/{alert['path']}\n\n"
                            "Pour ne plus recevoir ces alertes : « Ma délégation » sur le site.\n")
        try:
            smtp.send_message(message)
        except smtplib.SMTPException:
            failed += 1
    mails = sum(1 for a in alerts if a['email'])
    print(f'{mails - failed} e-mail(s) envoyé(s), {failed} échec(s).')

# Notifications sur les appareils abonnés (facultatif : secret VAPID_PRIVATE_KEY).
private = os.environ.get('VAPID_PRIVATE_KEY')
if private:
    from pywebpush import webpush, WebPushException
    sent = lost = 0
    for alert in alerts:
        for sub in alert.get('push', []):
            try:
                webpush({'endpoint': sub['endpoint'], 'keys': {'p256dh': sub['p256dh'], 'auth': sub['auth']}},
                        json.dumps({'body': alert['subject'], 'path': alert['path']}),
                        vapid_private_key=private, vapid_claims={'sub': f'mailto:{sender}'}, ttl=86400, timeout=20)
                sent += 1
            except WebPushException as error:
                lost += 1
                if error.response is not None and error.response.status_code in (404, 410):  # appareil désabonné
                    gone = urllib.request.Request(f'{url}/rest/v1/rpc/asm_push_gone', data=json.dumps({'p_token': token, 'p_endpoint': sub['endpoint']}).encode(),
                                                  headers={'apikey': key, 'Content-Type': 'application/json'})
                    urllib.request.urlopen(gone, timeout=30).close()
            except Exception:  # jamais l'adresse de l'appareil dans le journal public
                lost += 1
    print(f'{sent} notification(s) envoyée(s), {lost} échec(s).')
