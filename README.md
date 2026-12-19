# LeadPilot

Mini CRM Sharpify darba intervijas uzdevumam. Publiskā forma apkopo pieteikumus, Inbox palīdz tos apstrādāt, un Telegram paziņo par jaunu līdu.

## Arhitektūra

1. **Forma** `/` pārbauda laukus pārlūkā ar Zod. `POST /api/leads` pārbauda ievadi vēlreiz, piemēro pieprasījumu limitus un saglabā pieteikumu PostgreSQL. Atkārtots pieprasījums ar to pašu iesnieguma ID neveido otru ierakstu.
2. **Apstrāde** sākas pēc HTTP atbildes ar Next.js `after()`. Groq modelis `openai/gpt-oss-20b` atgriež prioritāti, pamatojumu un sarunas sākumu strukturētā formātā. AI saņem nozari, apgrozījuma intervālu un mērķa tekstu, kurā pirms nosūtīšanas aizstāj atpazīstamus kontaktus un pieteikumā norādīto vārdu. Kontaktu laukus un uzņēmuma lauku modelim nesūta.
3. **Telegram** saņem uzņēmumu, prioritāti, pamatojumu un Inbox saiti. AI pieprasījumam ir 7,5 sekunžu limits. Ja vērtējums nav pieejams, Telegram saņem paziņojumu bez tā. Vērtējums un nosūtīšanas statuss ir pastāvīgi saglabāti.
4. **Atkārtošana** izmanto Supabase Cron. Ik pēc 15 sekundēm datubāze pārbauda, vai ir gatavi darbi, un izsauc aizsargātu Vercel endpointu tikai tad, kad ir darbs. Īslaicīga datubāzes rezervācija novērš vienlaicīgu tā paša pieteikuma apstrādi. Pēc kļūmes katram darbam paredzēti līdz pieciem automātiskiem atkārtojumiem. Inbox ļauj darbu atkārtot arī manuāli.
5. **Inbox** `/inbox` ik pēc piecām sekundēm ielādē datus no aizsargāta API. Filtri un kārtošana darbojas datubāzē. Statusa maiņa un vēstures ieraksts tiek saglabāti vienā transakcijā ar PostgreSQL trigeri.

Parastā režīmā pieteikums redzams nākamajā Inbox atjaunošanās reizē un Telegram tiek mēģināts sasniegt dažu sekunžu laikā. Groq vai Telegram nepieejamības laikā izpildes laiku nosaka atkārtojumi. Ja Telegram pieņem ziņu, bet savienojums pārtrūkst pirms atbildes saņemšanas un rezultātu neizdodas saglabāt, atkārtojums var nosūtīt otru ziņu.

## Lokālā konfigurācija

Nepieciešams Node.js 22 vai jaunāks un Supabase projekts ar ieslēgtu Data API.

1. Papildini esošo `.env` ar trūkstošajiem mainīgajiem no `.env.example`. Lokālās vērtības var glabāt arī `.env.local`.
2. Supabase SQL Editor secīgi izpildi migrācijas `supabase/migrations/`. Pirmā izveido tabulas un funkcijas. Otrā reģistrē atkārtojumu plānotāju.
3. Lai ieslēgtu Telegram paziņojumus, iestati abus Telegram mainīgos. Sarunā ar [BotFather](https://t.me/BotFather) izveido botu vai izmanto esošo. Privātajā tērzēšanā nosūti botam `/start`. Grupai pievieno botu un tajā nosūti botam adresētu komandu. No `getUpdates` atbildes paņem paredzētās tērzēšanas `message.chat.id`.
4. Palaid projektu.

```bash
npm ci
npm run dev
```

Forma pieejama [http://localhost:3000](http://localhost:3000), Inbox — [http://localhost:3000/inbox](http://localhost:3000/inbox).

| Mainīgais | Vērtība |
| --- | --- |
| `SUPABASE_URL` | Supabase projekta URL. Ja norādīts `SUPABASE_REST_URL`, lietotne izmanto šo Data API adresi. |
| `SUPABASE_SECRET_KEY` | Supabase servera atslēga. Vecākam projektam var izmantot `SUPABASE_SERVICE_ROLE_KEY`. |
| `GROQ_API_KEY` | Groq API atslēga. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Izvēles konfigurācija. Paziņojumi darbojas, ja norādīta gan bota atslēga, gan tērzēšana. |
| `INBOX_PIN` | Nejauši izvēlēts PIN ar 6 līdz 12 cipariem. |
| `SESSION_SECRET`, `CRON_SECRET` | Divas neatkarīgas nejaušas virknes. Katrai ģenerē atsevišķu vērtību ar `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"` un saglabā privāti. |
| `APP_URL` | Lietotnes pamata adrese Telegram saitē. Lokāli `http://localhost:3000`. |

Ja lieto Windows PowerShell, vari izpildīt `npm.cmd` ar tām pašām komandām. Lokāli tūlītējā apstrāde darbojas no Next.js. Cron atkārtošanai ir nepieciešama no Supabase sasniedzama HTTPS adrese.

## Publicēšana Vercel

1. Izveido GitHub repozitoriju un augšupielādē projekta failus. Pirms pirmā commit pārbaudi `git status --short`. Git un Vercel CLI ignorē ENV failus ar vērtībām.
2. Importē repozitoriju Vercel, izvēlies Next.js un Node.js 22 vai jaunāku versiju. Pievieno servera mainīgos Vercel sadaļā **Settings → Environment Variables**. `APP_URL` jābūt publiskajai Production HTTPS pamata adresei.
3. Publicē un pārbaudi, ka `/` un `/inbox` ir sasniedzami, kā arī ka Vercel aizsardzības iestatījumi ļauj Supabase izsaukt `/api/internal/jobs`. Šis endpoints pārbauda atsevišķu autorizācijas noslēpumu.
4. Supabase Vault sadaļā **Secrets** pievieno `leadpilot_app_url` ar Production pamata adresi un `leadpilot_cron_secret` ar identisku Vercel `CRON_SECRET` vērtību. To izdara vienu reizi. Plānotāja izpildi pārbaudi Supabase Cron skatā. Vercel Cron konfigurācija nav nepieciešama.

## Pārbaude

```bash
npm run lint
npm run typecheck
npm run build
```

1. Anonīmā pārlūka logā atver `/inbox` un pārliecinies, ka redzams PIN ekrāns. `GET /api/inbox/leads` bez sesijas jāatgriež 401.
2. Iesniedz skaidri marķētu testa pieteikumu ar izdomātiem kontaktiem. Pārbaudi apstiprinājumu un Supabase tabulas `leads` un `lead_status_history`.
3. Pieslēdzies Inbox. Pieteikumam jāparādās automātiski. Atver detaļas un pārbaudi prioritāti, pamatojumu un sarunas ieteikumu. Ja Telegram ir ieslēgts, pārbaudi nosūtīšanas statusu un pašu ziņu norādītajā tērzēšanā.
4. Maini statusu uz **Tikšanās norunāta**. Pārlādē lapu un pārbaudi statusu, statistiku un jauno vēstures ierakstu.
5. Kļūmes scenārijam izmanto testa vidi. Ar nederīgu Groq atslēgu pieteikumam jāsaglabājas un Telegram ziņai jābūt bez vērtējuma. Atjauno atslēgu un pārbaudi automātisko vai manuālo pārvērtēšanu.

## Drošība

Visām lietotnes tabulām ieslēgts RLS, un anonīmajām un autentificētajām Supabase lomām nav piešķirta pieeja datiem vai RPC. Next.js serveris lieto servera atslēgu un pārbauda atsevišķu Inbox sesiju. Sesijai ir parakstīts astoņu stundu sīkfails ar `HttpOnly`, `SameSite=Lax` un ražošanā `Secure`. PIN maiņa anulē esošās sesijas.

Publiskajai formai ir slēptais pretspama lauks, pieprasījuma izmēra limits, viena avota un kopējie iesniegšanas limiti. PIN mēģinājumi ir ierobežoti gan vienam avotam, gan kopā. Serveris saglabā avota HMAC identifikatoru ar termiņu. Mutācijas no pārlūka pārbauda pieprasījuma izcelsmi.
