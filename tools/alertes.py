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
    print(f'{len(alerts) - failed} alerte(s) envoyée(s), {failed} échec(s).')
