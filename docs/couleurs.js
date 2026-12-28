// Couleur principale du drapeau de chaque pays (code à deux lettres), assez foncée pour rester lisible.
const COUNTRY_COLORS = Object.fromEntries(Object.entries({
  '#1d7a3c': 'SA PK BD NG IE IT MX BR DZ MR TM ZM ZW JM GY DM MV LY IR IQ AF CI NE ZA TZ ET GH GN ML SN CM BF BJ TG GW GM MG BI KM ST CV MZ',
  '#c02a2f': 'CH DK NO CA JP CN PL AT TR TN MA VN LB PE ID SG MC MT LV GE BH QA AE JO KW OM YE SY SD SS EG MY NP BT LK KG ME AL MK HR RS SI BY HU BG TJ TL PG TO WS VU KE MW AO UG ER LR SL',
  '#1f4e9c': 'FR GB US AU NZ EU FI IS SE GR IL HN NI SV GT UY AR CU PR DO HT PA CL CZ SK RU RO MD AD LI LU NL PH TH KH LA KR KP KZ UZ AZ MN MM FJ TV FM MH NR SB KI PW CK SO CD CG CF TD GA GQ NA BW RW LS SZ DJ VE CO EC BO PY CR BZ BS BB AG KN LC VC TT GD SR XK BA CY',
  '#8a6d00': 'ES BE DE UA LT VA BN MU SC',
  '#1b6f8c': 'EE',
  '#b4571e': 'IN AM',
  '#7a2e5a': 'PT',
}).flatMap(([color, codes]) => codes.split(' ').map((code) => [code, color])));
