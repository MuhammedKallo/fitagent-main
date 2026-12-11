# FitAgent — profil API'si, egzersiz kataloğu ve haftalık plan

Son token azaltma değişikliği **henüz test edilmedi ve canlı Groq ile denenmedi** (kullanıcı isteği). Önceki 225 test ve canlı başarı aşağıdaki önceki sürüme aittir. Güncel ayarlar:

```dotenv
GROQ_CANDIDATE_LIMIT=12
GROQ_SEARCH_TOKENS=1024
GROQ_SCHEDULE_TOKENS=2048
GROQ_VALIDATE_TOKENS=1024
GROQ_HISTORY_TOKENS=512
GROQ_FINAL_TOKENS=512
```

Bunlar `backend/.env.example` içinde tanımlıdır; mevcut `backend/.env` değiştirilmedi. Aday sınırı 3..50, çıktı bütçeleri 128..8192 aralığındadır. Aynı Groq modeli kullanılır. Çıktı bütçesi modelin muhakeme tokenlarını da kapsayabilir; yeterliliği bu değişiklikte ölçülmedi. `finish_reason=length` kayıt yapılmadan `groq_output_truncated` ile durur.

Agent araması mevcut Python ortam/ekipman/seviye/hareket/kas filtrelerini tüm katalogda uygular; ardından en az temsil edilen birincil kas grubunu, yeni kas kapsamını ve yeni hareket türünü tercih ederek sabit sıralı aday seçer. Son eşitlik mevcut hedef/ID sırasıyla çözülür. En fazla ayarlanan aday sayısı modele döner; kısıtlar veya aday sınırı plan üretilemediğinde otomatik genişletilmez. Kişisel veri istemeyen public `GET /exercises` davranışı değişmedi.

Modele adayların yalnız ID/kas grupları/türü, taslağın `draft_id` ve kısa süre/set/sayı özeti gider. Tam katalog, tam plan şeması, tam haftalık taslak, reçeteler ve aramadaki hareket etiketleri gönderilmez. Revizyon da tam eski plan yerine kısa özet alır; karar/history_token alanları korunur. Doğrulama sonucu yalnız başarı ve gerekirse kısa hata kodlarıdır. Araç sırası arama → planlama → doğrulama şeklindedir (revizyonda önce geçmiş); her istekte yalnız o aşamanın aracı sunulur. Başarılı doğrulama sonrası final isteğinde `tools` ve `tool_choice` gönderilmez. Python araçları, çalışmaya özel tam taslak, bağımsız son doğrulama ve tam API plan yanıtı korunur; HTTP retry veya sessiz fallback eklenmedi. Araç eşleştirme ve çıktı bütçeleri [Groq API sözleşmesine](https://console.groq.com/docs/api-reference) göre düzenlendi.


Bu token azaltma adımında değişen dosyalar: `backend/app/{config,workout_agent,groq_client}.py`, `backend/.env.example`, `backend/prompts/workout_{agent,basic,revision}_v2.txt`, `backend/scripts/{compare_prompts,check_groq_draft_flow}.py`, `backend/tests/{test_agent,test_groq_limits,test_revisions,test_draft_protocol}.py`, `README.md`, `docs/PROMPT_KARSILASTIRMA.md`, `docs/GROQ_ARAC_DOGRULAMA.md`. Test dosyaları yeni sözleşmeye uyarlandı ve aday çeşitliliği/final istek sözleşmesi kontrolleri eklendi; bu adımda çalıştırılmadı.


11 Aralık 2026: `draft_id` protokolüyle **tek canlı Groq API akışı geçti**: üçüncü model isteği → gerçek Python doğrulama aracı → dördüncü istek/final → bağımsız son doğrulama → geçici SQLite'a kayıt → API'den aynı planı okuma. **225 backend testi**, lint ve TypeScript başarılı. Ayrıntılar ve güvenli kanıt: [araç protokolü raporu](docs/GROQ_ARAC_DOGRULAMA.md). Bu canlı üretim testi mobil cihaz veya canlı revizyon testi değildir.

Önceki **TPM 8000 / HTTP 429 / Retry-After 1 saniye** bulgusu [limit raporunda](docs/GROQ_LIMIT_DOGRULAMA.md) korunur. Sonraki eski denemelerde görülen `400 tool_use_failed` ayrı bir hatadır; yeni başarılı koşu hesap limitini kaldırmaz. Aşağıdaki 6 Aralık anahtar eksikliği ve test sayıları tarihli kayıtlardır.

## 6 Aralık 2026: yerel ders demosu

Güncel teslim, profil → plan → antrenman sonucu → açık kullanıcı eylemiyle plan değerlendirme → sürüm/geçmiş zincirini içerir. Ayrıntılı sonuçlar ve değişen dosyalar: [demo doğrulama raporu](docs/DEMO_DOGRULAMA_RAPORU.md). Prompt karşılaştırmasının yöntemi: [karşılaştırma rehberi](docs/PROMPT_KARSILASTIRMA.md). Bu ortamda backend Groq anahtarı bulunmadı; gerçek model çalışması ve canlı prompt karşılaştırması **doğrulanmadı**. Kural tabanlı, sahte istemci ve gerçek model testleri birbirinden ayrılır.

Son kontroller: **195 backend testi, 58 Node testi**, lint ve TypeScript başarılı. Gerçek macOS Chrome/FastAPI/geçici SQLite ders akışı ve ayrı sahte Groq revizyon akışı geçti. Web/iOS/Android JavaScript export başarılı; fiziksel iOS/Android cihazı ve canlı Groq testi yapılmadı. Aşağıdaki eski aşama sonuçları tarihli çalışma kayıtlarıdır; güncel toplamlar bunlardır.

### Temiz macOS kurulumu ve başlatma

Node 22.18+ ve Python 3.11+ kurulu olsun. Bütün komutlar proje kökünde çalışır; aşağıdaki `cd` yolunu kendi checkout konumunuza göre ayarlayın. Birinci terminal:

```sh
cd /Users/ahin/Desktop/fitagent-main
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
test -f backend/.env || cp backend/.env.example backend/.env
python -m backend.app.database
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

İkinci terminal:

```sh
cd /Users/ahin/Desktop/fitagent-main
curl --fail http://127.0.0.1:8000/health
npm ci
test -f .env || cp .env.example .env
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://localhost:8000 npm start
```

`/health` yanıtı `{"status":"ok"}` olmalı; DB bağlantısı da kontrol edilir. Expo terminalinde `w` web'i açar. Swagger `http://localhost:8000/docs` adresindedir. Mevcut `.env` dosyalarının üzerine yazmayın. `npm run reset-project` demo başlatma komutu değildir.

Groq için **yalnız `backend/.env`** dosyasını yerel editörde düzenleyin:

```dotenv
GROQ_API_KEY=<yerel gerçek anahtar>
GROQ_MODEL=openai/gpt-oss-20b
GROQ_TIMEOUT_SECONDS=20
```

Backend'i yeniden başlatın. Anahtarı örnek dosyaya, Git'e, loglara veya Expo `.env` dosyasına koymayın; `EXPO_PUBLIC_` adı kullanmayın. Özette **Kural tabanlı** seçimi `mode: "rule_based"`, **AI ile oluştur** seçimi `mode: "groq"` gönderir. Plan değerlendirme Groq kullanır; yalnız ağrı/yetersiz geçmiş korumaları model çağırmadan mevcut planı koruyabilir. Hata halinde sessiz fallback yoktur.

### Fiziksel telefon

1. Bilgisayar ve telefonu aynı güvenilen Wi-Fi ağına bağlayın. macOS Wi-Fi IP'sini Ağ ayarlarından veya `ipconfig getifaddr en0` ile bulun; arayüz adı farklı olabilir.
2. Telefon tarayıcısında `http://<bilgisayar-IP>:8000/health` açın. Açılmıyorsa Expo'ya geçmeden backend host/port, macOS güvenlik duvarı ve ağ izolasyonunu kontrol edin.
3. Aşağıdaki komutlarda örnek IP'yi bilgisayarınızın gerçek LAN IP'siyle değiştirip Expo'yu başlatın. Telefonda `localhost` bilgisayar değildir. API adresini değiştirince tam reload yapın; oturum farklı backend'e sessizce taşınmaz.
4. SDK 57 ile uyumlu Expo Go'da terminaldeki QR kodunu açın. Expo Go'nun SDK sürümü uyumlu değilse development build kullanın. Bu teslimde fiziksel telefon testi yapılmadı.

```sh
# Örnek IP; kendi bilgisayarınızın adresiyle değiştirin.
FITAGENT_LAN_IP=192.168.1.10
curl --fail "http://${FITAGENT_LAN_IP}:8000/health"
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npm start -- --lan
```

İsteğe bağlı **yerel development build** hazırlığı aşağıdadır; bu komutlar bu teslimde çalıştırılmadı. `expo-dev-client` mevcut bağımlılıklarda yoktur; ilk komut bunu SDK'ya uygun kurar. iOS için Xcode ve cihaz imzalama, Android için Android Studio/SDK ve USB debugging gerekir. Üretilen `ios/` / `android/` dosyalarını elle oluşturmayın veya düzenlemeyin:

```sh
npx expo install expo-dev-client
# Kendi bilgisayarınızın LAN IP'si:
FITAGENT_LAN_IP=192.168.1.10
# Bir platform seçin, fiziksel cihaz bağlıyken:
EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo run:ios --device
# veya
EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo run:android --device
# Kurulu development build için sonraki çalıştırmalar:
EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo start --dev-client --lan
```

Kurulum ayrımı resmi [Expo ortam kurulumu](https://docs.expo.dev/get-started/set-up-your-environment/) ve [development build rehberine](https://docs.expo.dev/develop/development-builds/introduction/) göre kontrol edildi. Bu görevde derleme/publish/EAS işlemi veya uzak depoya push yapılmadı.

### Kullanıcı ve sınıf demosu (yaklaşık 8 dakika)

1. `backend/fixtures/demo_profiles.json` içindeki `home_dumbbell_mat_45` örneğini kullanın: sentetik yetişkin, başlangıç, ev, dambıl + mat, pazartesi/çarşamba/cuma, 45 dakika. **Kaydet ve özetimi gör** ile kaydedin.
2. Anahtarsız gösterimde **Kural tabanlı → Planımı Oluştur** seçin. Gerçek model gösteriminde anahtar tanımlıysa **AI ile oluştur** seçin; `generated_by` rozetini gösterin. Üç günlük planı, katalogdan TR/EN adları ve süreleri inceleyin.
3. Pazartesiyi **Tamamlandı**, zorluk **5/5**, ağrı **kapalı** kaydedin. Çarşambayı **Atlandı** kaydedin. Haftalık sayaç `1/3`, atlanan `1`, işaretlenmeyen `1` olur. Serbest not varsa agent'a gönderilmez.
4. **Planımı Değerlendir** düğmesine açıkça basın. Anahtar yoksa anlaşılır hata ve mevcut planın korunduğunu gösterin. Anahtar varsa `get_workout_progress` araç olayını gösterin; son 28 UTC gününde henüz gelmemiş günler değerlendirmeye alınmaz.
5. `keep` sonucu gerekçeyi ve aynı ID'yi korur. `revise` sonucunda gerçek fark listesini, **Yeni planı aç** ve **Önceki planı görüntüle** bağlantılarını gösterin. Eski geri bildirimler eski sürümde kalır; yeni sürümün kayıtları ayrı başlar.
6. Uygulamayı/tarayıcıyı normal kapatıp açın. **Kayıtlı profilimi gör** ve **Planımı Gör** ile profil, son plan ve geçmişi GET üzerinden geri yükleyin. Yeni POST yapılmamalı.
7. Backend'i durdurun, kaydetme/okuma hatasını ve girdilerin korunmasını gösterin; yeniden başlatıp elle tekrar deneyin. Ağrı bildirimi ekleyip yeniden değerlendirdiğinizde sunucu otomatik revizyonu durdurur; tıbbi öneri üretmez.

### Ders kavramı → gerçek uygulama

| Kavram | Dosya / fonksiyon |
| --- | --- |
| Profil doğrulama ve sahiplik | `backend/app/schemas.py:ProfileInput`, `auth.py:current_session` |
| Araç JSON şeması, allowlist ve gerçek yürütme | `backend/app/workout_agent.py:tool_schemas`, `generate_agent_plan` içindeki `execute` |
| Arama ve Python planlama | `backend/app/exercises.py:search_exercises`, `plans.py:create_workout_schedule` |
| HTTP'den bağımsız doğrulama | `backend/app/plans.py:validate_workout_plan`; endpoint'lerde ayrı son kontrol |
| Araç sonucu modele geri verme | `workout_agent.py` içindeki `role: tool` mesajı ve sonraki `client.complete` |
| Geçmiş aracı ve veri minimizasyonu | `backend/app/revisions.py:get_workout_progress`; `workouts.py:list_workout_history` |
| Gerçek keep/revise kararı | `workout_agent.py:AgentRevisionDecision`, `revisions.py:revise_plan` |
| Sunucu güvenlik kuralları | `revisions.py:revise_plan` ağrı, geçmiş, profil/geri bildirim snapshot kontrolleri |
| Atomik sürüm ve tekrar gönderim | `models.py:PlanState/PlanVersion`, `revisions.py` CAS işlemi, `workouts.py:save_feedback` upsert |
| Prompt tasarımı | `backend/prompts/workout_basic_v2.txt`, `workout_agent_v2.txt`, `workout_revision_v2.txt` |
| Sabit koşullarla karşılaştırma | `backend/scripts/compare_prompts.py:main`; aynı profiller/model/araçlar/validator |
| Mobil API, yüklenme ve hatalar | `src/services/plan-service.ts`, `workout-service.ts`, `src/components/fitagent/plan-revision.tsx` |
| Kalıcılık kanıtı | `backend/scripts/lesson_demo.py:main`, `scripts/smoke-web.mjs --lesson` |

### Doğrulama komutları ve kanıt türleri

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-test.txt
python -m pytest backend/tests -q
npm test
EXPO_NO_TELEMETRY=1 npm run lint
npm run typecheck
python -m backend.scripts.lesson_demo --mode rule_based
python -m backend.scripts.lesson_demo --mode groq
python -m backend.scripts.compare_prompts

# Gerçek Chrome, gerçek FastAPI, geçici SQLite; port 18765 boş olmalı.
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 \
  npx expo export --platform web --output-dir /private/tmp/fitagent-final-web
node scripts/smoke-web.mjs /private/tmp/fitagent-final-web --lesson

# AYRI test: yalnız sahte Groq, gerçek Python araçları/API/SQLite. Canlı model kanıtı değildir.
node scripts/smoke-web.mjs /private/tmp/fitagent-final-web --revision-test
```

Canlı ders kanıtı `lesson_demo --mode groq` ile üretilir. Olaylar yalnız araç adını, yürütme olayını, sonraki model isteğine iletilen araç sonucu sayısını ve bağımsız son doğrulamayı içerir; token, profil/not gövdesi veya gizli muhakeme içermez. `groq_not_configured` durumunda gerçek model başarısı kaydedilmez. `compare_prompts` anahtar yoksa **0 canlı çalıştırma** ve `not_verified` raporu üretir. `--revision-test` yalnız `backend/tests/demo_revision_app.py` test sunucusunu kullanır; normal uygulamada sahte model modu yoktur.

Yerel ders demosu: Expo/React Native profil formu → FastAPI → SQLite → aynı anonim oturumla geri yükleme. Mevcut ana sayfa, profil, özet, görünüm ve TR/EN desteği korunur.

JSON egzersiz kataloğu ve herkese açık arama API'si vardır. Plan üretiminde `rule_based` ve `groq` modları, geri bildirime göre değerlendirmede ayrı Groq akışı bulunur. Yeni revizyonlar eski plana bağlanır; eski plan ve sonuçlar korunur. Önceki `FITAGENT_MEVCUT_DURUM_RAPORU.txt`, Aşama 1 öncesinin tarihli incelemesidir.

## Gereksinimler

- macOS için aşağıdaki komutlar; Node LTS, SDK 57 için minimum 22.13.x. Node tabanlı testler `registerHooks` kullandığından Node 22.18+ veya güncel LTS kullanın. İncelemede Node 26.5.0 / npm 11.17.0 kullanıldı.
- Python 3.11+; doğrulanan ortam Python 3.13.14.
- Telefon için SDK 57 ile uyumlu Expo Go veya development build; web için tarayıcı.
- Paket yöneticisi npm; `package-lock.json` üzerinden kurulum. Yeni Expo/native paketleri için `npx expo install <paket>` kullanın.

SDK eşleşmesi: [Expo SDK 57 referansı](https://docs.expo.dev/versions/v57.0.0/). Public adres yapılandırması: [Expo ortam değişkenleri](https://docs.expo.dev/guides/environment-variables.md). Native token deposu: [SDK 57 SecureStore](https://docs.expo.dev/versions/v57.0.0/sdk/securestore.md).

## macOS: backend kurulumu ve başlatma

Bütün komutları proje kökünden çalıştırın:

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
test -f backend/.env || cp backend/.env.example backend/.env
python -m backend.app.database
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Makinede `python3` 3.11'den eskiyse uygun sürümle, örneğin `python3.13 -m venv backend/.venv`, ortam oluşturun. `--host 0.0.0.0` aynı ağdaki telefonun bağlanmasını sağlar; yalnız bilgisayarda demo için `--host 127.0.0.1` kullanılabilir. Bu uygulama yalnızca güvenilen yerel demo ağı içindir; HTTPS/public hosting yapılandırılmamıştır.

- Sağlık: `http://localhost:8000/health`
- Swagger: `http://localhost:8000/docs`
- OpenAPI: `http://localhost:8000/openapi.json`

Varsayılan DB, çalışma dizininden bağımsız olarak `backend/data/fitagent.sqlite3` dosyasıdır. `python -m backend.app.database` ve uygulama başlangıcı tabloları idempotent oluşturur; mevcut kayıtları silmez. `workout_plans` planları, `workout_feedback` sonuçları, `plan_state` etkin planı ve `plan_versions` sürüm bağlarını tutar. Alembic veya sürümlü migration sistemi bulunmuyor; eksik tablolar mevcut `Base.metadata.create_all` ile eklenir ve eski oturumların etkin plan bağı idempotent hazırlanır. Mevcut sütunlar değiştirilmez; gelecekte sütun değişiklikleri açık migration gerektirir. SQLite dosyası korunursa backend restart'ında oturumlar, profiller, planlar ve sonuçlar korunur. Eski tablo/verilerin korunması geçici SQLite testinde doğrulanır.

Egzersiz kataloğu `backend/data/exercises.json` dosyasında ayrı tutulur; SQLite'a kopyalanmaz. Sunucu açılışında bir kez yüklenip doğrulanır. Dosya bozuk veya eksikse sunucu açılmaz; dosyayı değiştirdikten sonra sunucuyu yeniden başlatın.

`backend/.env`:

| Değişken | Varsayılan / görev |
| --- | --- |
| `DATABASE_URL` | Belirtilmezse `backend/data/fitagent.sqlite3`; yalnız `sqlite:///...` desteklenir. Göreli yol verilirse başlatılan çalışma dizinine göredir. |
| `CORS_ORIGINS` | Virgülle ayrılmış tam origin'ler; varsayılan `http://localhost:8081,http://127.0.0.1:8081`. |
| `SESSION_DAYS` | 30; izinli 1–365. Oturum oluşturulurken sabit bitiş tarihi hesaplanır. |
| `GROQ_API_KEY` | Yalnız `backend/.env` veya backend process ortamı; eksikse Groq modu 503 döner. `EXPO_PUBLIC_` öneki kullanmayın. |
| `GROQ_MODEL` | `openai/gpt-oss-20b`; yerel function calling destekleyen bir Groq model ID'si. |
| `GROQ_TIMEOUT_SECONDS` | Model isteği başına 20 saniye; izinli 1–60. Toplam agent döngüsü bütçesi 120 saniye. |

`.env`, `.venv`, Python cache'leri ve SQLite dosyaları Git dışında. Belirteç veya profil gövdeleri uygulama log'larına yazılmaz; sunucuyu `--no-access-log` ile çalıştırın. API hata mesajları raw Pydantic input'larını yansıtmaz. DB demo profilini düz metin/JSON olarak saklar; disk şifreleme veya hesap kurtarma sistemi yok.

## Expo ve API adresi

İkinci terminal, proje kökü:

```sh
npm ci
test -f .env || cp .env.example .env
npm start
```

Var olan `.env` dosyanız varsa üzerine yazmayın, adresi düzenleyin:

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://localhost:8000
```

Bu değer public uygulama yapılandırmasıdır; buraya API anahtarı koymayın. Merkezi istemci `src/services/api-client.ts`, oturum/profil akışı `src/services/profile-service.ts` içindedir. Ekranlar doğrudan HTTP çağırmaz. Adres değişince tam reload yapın.

| Çalıştırılan istemci | Backend adresi örneği |
| --- | --- |
| Bilgisayardaki web / iOS Simulator | `http://localhost:8000` |
| Android Studio emulator | Genellikle `http://10.0.2.2:8000` |
| Fiziksel telefon | `http://<bilgisayarin-LAN-IPv4-adresi>:8000` |

Fiziksel telefon için:

1. Telefon ve bilgisayarı aynı güvenilen Wi-Fi ağına bağlayın; AP/client isolation veya güvenlik duvarının 8000 portunu engellemediğini kontrol edin.
2. macOS Sistem Ayarları → Ağ bölümünden bilgisayarın yerel IPv4 adresini bulun.
3. Expo `.env` adresini bu IPv4 ile ayarlayın. Telefonda `localhost` bilgisayarı göstermez.
4. Backend'i `--host 0.0.0.0` ile açın; telefon tarayıcısından `http://<LAN-IP>:8000/health` kontrolünü yapın.
5. `npm start` QR kodunu uyumlu Expo Go/development build ile açın. Metro bağlantısı ile backend bağlantısı ayrıdır; Expo tunnel FastAPI'yi otomatik tünellemez.
6. Tarayıcıdan LAN adresiyle Expo web açıyorsanız `backend/.env` içine o web origin'ini de ekleyip backend'i yeniden başlatın; örneğin `http://192.168.1.20:8081`. CORS'ta wildcard kullanılmaz. Native istemci tarayıcı CORS kurallarına tabi değildir.

Mevcut platform komutları:

```sh
npm run web
npm run ios
npm run android
```

Bunlar `expo start --web/--ios/--android`; native build üretmez. Yerel iOS Simulator macOS/Xcode gerektirir. Bu aşamada `ios/` veya `android/` elle oluşturulmadı. `expo-secure-store` SDK uyumlu sürümü `npx expo install expo-secure-store` ile eklendi ve config plugin'i kaydedildi. Native modül Expo Go istemcisinde bulunmuyorsa uygun development build gerekir; native test yapılmadığı için kurulu istemcinizin uyumluluğunu doğrulayın.

## Oturum ve profil davranışı

- İlk açılışta kayıtlı belirteç varsa `GET /profile` çalışır. Belirteç yoksa boş profil akışı açılır; yeni oturum ilk geçerli kaydetmede oluşturulur.
- Kaydetmede `POST /sessions` gerekiyorsa çağrılır, token **önce** depoya yazılır; ardından `PUT /profile`. Depolama başarısızsa profil yazılmaz.
- iOS/Android token: `expo-secure-store`, cihazın güvenli depolama API'si. Profilin kendisi cihaz diskine ayrıca yazılmaz.
- Web token: origin'e bağlı `localStorage`. Tarayıcı kapatılıp açılmasına dayanır; JavaScript tarafından okunabilir ve native SecureStore ile aynı korumayı sağlamaz. Yalnız sentetik ders verisi kullanın. Tarayıcı verisini silmek/başka origin-port kullanmak oturuma erişimi kaybettirir.
- Token backend adresine de bağlanır. Adres değişirse eski token başka sunucuya gönderilmez; eski adresi geri yükleyin veya açık uyarıyı okuyarak yeni anonim oturum düğmesini kullanın. Yeni oturum eski profilin sahipliğini taşımaz.
- Token sunucuda SHA-256 digest olarak tutulur; plaintext token yalnız oluşturma yanıtında döner. Bearer token'ı bilen oturum sahibidir; hesap/parola/e-posta ve cihazlar arası kurtarma yok.
- Varsayılan 30 gün sonra geçersiz/sona ermiş oturum açıkça bildirilir. Yeni anonim oturum ancak kullanıcının düğmesine basmasıyla açılır; eski profil otomatik sahiplenilmez veya silinmez.
- Yalnız `404 profile_not_found` boş profil anlamına gelir. Ağ/timeout/401/5xx hata durumudur; restore hatasında retry ekranı açılır, kayıt yokmuş gibi devam edilmez.
- Kaydetme sırasında tekrar basmalar ve form değişimi context guard'ıyla engellenir; başarısız kaydetmede draft korunur ve aynı butondan tekrar denenir. İstek timeout'u 10 saniye; otomatik tekrar ve sessiz fallback yok. Timeout sonrasında ilk PUT sunucuda tamamlanmış olabilir; tekrar PUT aynı oturum profilini günceller, ikinci profil yaratmaz.
- Dil mevcut altyapıda native SQLite key-value/web localStorage ile ayrıca saklanır. Hata/loading mesajlarının TR/EN karşılıkları eklendi.
- Özet ekranındaki gün ve haftalık süre bir tercihtir; antrenman planı değildir.

## API sözleşmesi

Profil endpoint'leri `Authorization: Bearer <token>` gerektirir. Sahip body'den alınmaz; doğrulanmış oturumun digest'i üzerinden belirlenir. Bilinmeyen alanlar (`userId`, `sessionId` dahil) 422 ile reddedilir.

| Metot / rota | Sonuç |
| --- | --- |
| `GET /health` | 200 `{"status":"ok"}`; DB bağlantısı da kontrol edilir. |
| `POST /sessions` | 201 `{accessToken, tokenType:"bearer", expiresAt}`; rastgele 256 bit token. |
| `GET /profile` | 200 `{profile, updatedAt}`; yoksa 404 `profile_not_found`. |
| `PUT /profile` | 200 `{profile, updatedAt}`; aynı oturum için atomik create/update. |
| `DELETE /profile` | 204; yoksa 404. Sadece o profil silinir, oturum devam eder. Mobilde silme düğmesi bu aşamada eklenmedi. |
| `GET /exercises` | 200 `{items:[...], count:n}`; herkese açık katalog araması, boş eşleşmede `{items:[],count:0}`. |
| `POST /plans/generate` | 201 haftalık plan; oturumun kayıtlı profilinden üretir, bağımsız doğrulamadan sonra kaydeder. Profil yoksa 404; adaylar yetersizse 422. |
| `GET /plans/{plan_id}` | 200 kayıtlı plan; yalnız aynı oturuma ait ID okunur. Yoksa veya başka oturuma aitse 404. |
| `POST /plans/{plan_id}/revise` | 200 `{decision, reason_code, plan, previous_plan_id, changes, replayed}`; etkin planı değerlendirir. Yeni sürüm yalnız geçerli ve gerçekten farklı taslakta oluşur. |
| `GET /plans/{plan_id}/version` | 200 sürüm bağı, etkin plan ID'si, etkinlik durumu ve gerçek farklar; yalnız sahibine. |
| `POST /workouts/{workout_id}/feedback` | 200 sonuç kaydetme/güncelleme; planın sahibi oturumdan belirlenir. |
| `GET /progress` | 200 seçili hafta, planlı antrenmanlar, sayılar, oran ve oturuma ait tarih aralığı geçmişi. |

Hatalar: `{"error":{"code":"validation_error","message":"Invalid request data.","fields":[{"field":"heightCm","code":"invalid_value"}]}}`. 401 `session_required`/`invalid_session`, 404 `profile_not_found`, 422 `validation_error`, DB kullanılamıyorsa 503 `storage_unavailable`. Mobil bu kodları TR/EN kullanıcı mesajına çevirir. Profil/token yanıtlarında `Cache-Control: no-store` bulunur. CORS preflight reddi middleware'in kendi 400 metin yanıtıdır; uygulama JSON hata sözleşmesinin dışındadır.

Sentetik PUT örneği (gerçek kişi bilgisi değil):

```json
{
  "name": "Demo Kullanıcı",
  "birthDate": "1990-04-15",
  "heightCm": 175.5,
  "weightKg": 72.5,
  "goal": "general_fitness",
  "additionalGoals": ["endurance"],
  "level": "beginner",
  "days": ["mon", "wed"],
  "durationMinutes": 30,
  "location": "home",
  "equipment": ["none"],
  "notes": "Sentetik ders demosu."
}
```

`ProfileForm` korunur: tarih `DD.MM.YYYY`, ölçüler string. `src/utils/profile-dto.ts`, ISO tarih/sayısal DTO dönüşümünü iki yönde yapar; virgül ve nokta ondalık giriş desteklenir.

## Egzersiz kataloğu ve arama

Tek katalog kaynağı UTF-8 `backend/data/exercises.json` dosyasıdır. 53 kayıt bu proje için özgün kısa TR/EN ad ve açıklamalarla yazıldı; dış veri kümesi veya üçüncü taraf açıklama kopyalanmadı. Katalog metinleri için harici kaynak/lisans kaydı gerekmedi. Kök `LICENSE` dosyası Expo başlangıç şablonuna aittir; katalog metinlerinin ayrıca yayımlanma lisansı bu depoda belirlenmemiştir. Açıklamalar hareketin kısa tarifidir; tıbbi öneri veya sonuç garantisi değildir.

Her kayıtta sabit `snake_case` ID; TR/EN ad ve kısa talimat; boş olamayan kas grupları, konumlar ve hareket etiketleri; seviye; hareket türü ve gerekli fiziksel ekipmanlar bulunur. `required_equipment: []` ekipmansız demektir. Kas grubu, etiket, seviye, konum, tür ve ekipman değerleri `backend/app/exercises.py` içindeki kontrollü enum'larla doğrulanır. Açılışta 40–60 kayıt sınırı, bütün alanlar, enum'lar, boş zorunlu listeler, kayıt içi yinelenen değerler ve benzersiz ID kontrol edilir. Hata varsa açık bir “Invalid exercise catalog” mesajıyla açılış durur. SQL tablosu/seed/migration katalog için kullanılmaz.

`search_exercises(catalog, *, location, level, equipment, muscle_groups, avoid_movement_tags, goal, limit)` HTTP'den bağımsız Python işlevidir; `GET /exercises` ve Groq aracı aynı işlevi çağırır. `candidate_summaries(items)` yalnız aday ID'si, kısa ad ve seçim alanlarını verir; kendisi model çağrısı yapmaz. Katalog endpoint'i kayıtlı profili sessizce okumaz. Serbest profil notundan hareket etiketi çıkarılmaz.

Sorgu kuralları:

1. `location` verilirse kayıt o konumda kullanılabilir olmalı. `level` üst sınırdır: `beginner` yalnız beginner, `intermediate` beginner + intermediate, `advanced` üç seviye. Verilmezse seviye filtresi yoktur.
2. `equipment` **atlanırsa** keşif amaçlı ekipman filtresi uygulanmaz. `equipment=none` açıkça ekipmansız aramadır. `equipment=gym`, mevcut profilin salon işaretidir ve **her salon ekipmanını sağlıyor sayılmaz**; bu sorguda da yalnız boş `required_equipment` kabul edilir. Bir veya birden fazla fiziksel ekipman bildirilirse egzersizin gereken ekipmanlarının **hepsi** bunlar içinde bulunmalıdır; ekipmansız egzersizler yine aday olabilir. `gym` veya `none` başka ekipmanlarla birleştirilemez. Mevcut profil `gym` seçerken tek tek salon ekipmanı bildiremez; gelecekte profil sözleşmesi genişletilmeden salon ekipmanı erişimi çıkarsanamaz. Katalogda makine ekipmanı enum'u da yoktur.
3. `muscle_groups` verilirse kayıt belirtilen gruplardan **en az birini** çalıştırmalı. `avoid_movement_tags` ile **herhangi bir** ortak etiketi olan kayıt dışlanır. Bu etiketler kullanıcının notundan otomatik üretilmez.
4. Kalan adaylar hedef tercihi puanı azalan, eşitlikte ID artan sırada döner. `lose_weight` ve `endurance`: cardio +2, `march` veya `step` +1. `build_muscle` ve `gain_strength`: strength +2, `squat`/`hip_hinge`/`pull` varsa +1. `flexibility`: mobility +2, `stretch` +1. `general_fitness`: strength +2, cardio +1, mobility +0. `goal` atlanırsa tüm puanlar 0, sıra ID'ye göredir. Hedef puanı konum/ekipman/seviye/kas/kısıt filtrelerini değiştirmez.
5. `limit` varsayılan 20, izinli 1–50. `count` dönen `items` sayısıdır, bütün filtre eşleşmelerinin toplamı değildir. Eşleşme yoksa HTTP 200 ve boş liste; kısıtlar gevşetilmez, sahte aday üretilmez.

Çoklu değerler **tekrarlanan query parametreleri** olarak gönderilir, virgülle birleşik tek değer olarak değil. Örnekler:

```sh
# Açıkça ekipmansız başlangıç profili, birden fazla kas grubu ve kaçınılan hareket:
curl -G 'http://localhost:8000/exercises' \
  --data-urlencode 'location=home' --data-urlencode 'level=beginner' \
  --data-urlencode 'equipment=none' \
  --data-urlencode 'muscle_groups=core' --data-urlencode 'muscle_groups=back' \
  --data-urlencode 'avoid_movement_tags=push' \
  --data-urlencode 'goal=general_fitness' --data-urlencode 'limit=10'

# İki fiziksel ekipman; dambıl + sehpa isteyen hareketler de aday olabilir:
curl -G 'http://localhost:8000/exercises' \
  --data-urlencode 'location=home' \
  --data-urlencode 'equipment=dumbbell' --data-urlencode 'equipment=bench'

# Ekipman filtresi atlanmış, katalog keşfi:
curl -G 'http://localhost:8000/exercises' --data-urlencode 'location=gym'

# Salon profil işaretiyle arama: yalnız ekipmansız adaylar:
curl -G 'http://localhost:8000/exercises' \
  --data-urlencode 'location=gym' --data-urlencode 'equipment=gym'
```

Geçersiz enum/limit/kombinasyonlar 422 `validation_error` döndürür; alan doğrulama için mevcut JSON hata sözleşmesi kullanılır. `GET /exercises` için Bearer token gerekmez. Swagger'da `http://localhost:8000/docs` üzerinden parametreler ayrı ayrı denenebilir.

Plan ekranı için aynı endpoint ayrıca tekrarlanan `ids` parametresi kabul eder: `GET /exercises?ids=bird_dog&ids=bodyweight_squat&limit=50`. En fazla 50 ID gönderilir; ID filtresi sonuç limitinden önce uygulanır. Bilinmeyen ID boş eşleşmedir. Mobil katalog servisi bir planın farklı ID'lerini en çok 50'şer gruplarla sorgular ve iki dildeki ad/açıklamaları bellekte tutar. Her egzersiz için ayrı istek yapılmaz; dil değişimi de ağ isteği gerektirmez.

Yeni egzersiz eklemek için yalnız JSON'a tüm zorunlu alanları içeren yeni bir kayıt ekleyin; ID'yi sabit ve benzersiz tutun, fiziksel ekipman/etiketleri şemadaki enum'lardan seçin, TR ve EN kısa özgün açıklamaları yazın. Gerekirse enum'ları ve arama belgelerini birlikte güncelleyin. Ardından `python -m pytest backend/tests -q` çalıştırıp backend'i yeniden başlatın. Bozuk JSON veya şema ihlali varsa açılış durur. Önerilen katalog boyutu 40–60; kod bu aralığı zorunlu kılar.

## Haftalık plan üretimi ve doğrulama

`POST /plans/generate`, Bearer oturumuna kayıtlı profili okur. Varsayılan `mode: "rule_based"` için `search_exercises` ile ortam, seviye, **bildirilmiş** ekipman, hedef ve isteğe bağlı kaçınılan hareket etiketlerine göre uygun adayları bulur. `create_workout_schedule` yalnız seçili günleri `mon`–`sun` sırasıyla doldurur. Aynı profil, katalog ve kısıtlar Python modunda aynı gün/egzersiz içeriğini üretir; plan ID'si ve oluşturulma zamanı her istekte yenidir. En az üç uygun egzersiz yoksa bu mod `422 insufficient_exercises` döner; kısıtlar gevşetilmez. `gym` profil işareti salon ekipmanlarına erişim sağlamaz; mevcut profil salon ekipmanlarını tek tek bildiremediğinden bu profilde yalnız ekipmansız adaylar seçilebilir. Serbest `notes` alanı hareket kısıtına çevrilmez.

Plan üretiminde her güne 3 dakika ısınma, 2 dakika soğuma ve süreye sığan en az üç, en çok on farklı egzersiz konur. Kuvvet için tekrar başına 4 saniye tahmin edilir; kardiyo/mobilite süreyle yazılır. Set sayısı ve dinlenme `backend/app/plans.py` içinde sabittir. `rest_seconds` her setten sonra, sıradaki egzersize geçiş dahil uygulanır; günün son setinden sonra dinlenme eklenmez. Günlük `estimated_total_seconds`, ısınma + soğuma + bütün set hareketleri + bu dinlenmelerin toplamıdır. Bu süre profilin seçtiği 15/30/45/60 dakikayı **aşmaz**; tam olarak o kadar dakika olma garantisi yoktur.

`validate_workout_plan` üreticiden bağımsız olarak taslağı profil ve kataloğa karşı yeniden kontrol eder: günler, katalog ID'leri, ekipman/ortam/seviye, kaçınılan hareketler, set/tekrar/süre/dinlenme aralıkları ve gerçek süre hesabı. Sonuç `valid` ile yapılandırılmış `{code, field}` hataları içerir. API son doğrulama hatasında `422 invalid_plan` ve aynı kodları `error.fields` içinde döndürür; geçersiz planı kaydetmez. Kayıtlar `workout_plans` tablosunda oturum digest'ine bağlı JSON gövdesidir; yeni üretim önceki planı değiştirmez. Katalog JSON olarak tek kaynak olmaya devam eder. `generated_by` kaynağı sunucu belirler: `rule_based` veya `llm_agent`.

Plan JSON alanları `snake_case` kullanır: `id`, `created_at`, `goal`, `generated_by`, `avoid_movement_tags`, `days`; günlerde `day`, `warmup_seconds`, `cooldown_seconds`, `estimated_total_seconds`, `exercises`; egzersizlerde `exercise_id`, `order`, `sets`, `repetitions` **veya** `duration_seconds`, `rest_seconds`. Kullanılmayan tekrar/süre alanı `null` döner. Profil API'sinin mevcut `camelCase` gövdesi aynen korunur.

```sh
# Önce POST /sessions yanıtındaki accessToken ile PUT /profile yapın.
TOKEN='<POST /sessions accessToken değeri>'

# Kayıtlı profilden plan oluşturun; gövde atlanabilir veya {} olabilir.
curl -X POST 'http://localhost:8000/plans/generate' \
  -H "Authorization: Bearer $TOKEN"

# Hareket kısıtı açıkça bildirilecekse kontrollü etiketleri gönderin.
curl -X POST 'http://localhost:8000/plans/generate' \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"avoid_movement_tags":["squat","jump"]}'

# Dönen id ile aynı oturumdan kayıtlı planı okuyun.
curl 'http://localhost:8000/plans/<plan-id>' \
  -H "Authorization: Bearer $TOKEN"
```

Geçersiz etiket veya yinelenen etiket 422 `validation_error` döner. Başka oturumun planı ile bilinmeyen ID aynı `404 plan_not_found` yanıtını verir. `GET /plans/{plan_id}` yeni plan üretmez. Endpoint'ler `/docs` içinde görülebilir. Profil sözleşmesinde yapılandırılmış hareket kısıtı alanı henüz olmadığından kısıtlar yalnız ilgili üretim isteğinde verilir ve planın içine kaydedilir.

## Groq agent kurulumu ve araç döngüsü

macOS'ta yukarıdaki venv/kurulum komutlarını kullanın; `httpx` çalışma zamanı bağımlılığı `requirements.txt` içindedir. Groq adapter'ı doğrudan `https://api.groq.com/openai/v1/chat/completions` adresine HTTPS isteği yapar. Ayrı Groq SDK kurulumu gerekmez. Var olan `backend/.env` dosyanızı koruyup aşağıdaki ayarları yerel olarak ekleyin:

```dotenv
GROQ_API_KEY=<yalnız backend için gerçek anahtar>
GROQ_MODEL=openai/gpt-oss-20b
GROQ_TIMEOUT_SECONDS=20
```

Anahtarı kök Expo `.env` dosyasına veya `EXPO_PUBLIC_` değişkenine koymayın. `backend/.env` Git dışında tutulur. Backend'i yeniden başlatın:

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Model ve arayüz 6 Aralık 2026 tarihinde resmi [Groq model belgesi](https://console.groq.com/docs/model/openai/gpt-oss-20b), [araç desteği tablosu](https://console.groq.com/docs/tool-use/overview) ve [Local Tool Calling](https://console.groq.com/docs/tool-use/local-tool-calling) belgesinden doğrulandı. Kullanılan arayüz `tools`/`tool_choice`, modelden gelen `tool_calls` ve `role: "tool"` + `tool_call_id` sonuç mesajlarıdır. GPT OSS 20B yerel araç çağrısını destekler; bu entegrasyon çağrıları sırayla işler. Sağlayıcı hata durumları [resmi hata kodları](https://console.groq.com/docs/errors) ile eşlenir.

Plan üretim agent'ının üç aracı vardır. Revizyon akışında bunlara `get_workout_progress` eklenir; ilk olarak `{}` argümanıyla çağrılması zorunludur. JSON şemaları `backend/app/workout_agent.py` içindeki Pydantic argüman modellerinden üretilir:

| Araç | Modelin verebildiği parametreler | Gerçek Python işlemi |
| --- | --- | --- |
| `search_exercises` | İsteğe bağlı `muscle_groups`, 1–50 `limit` | Sunucunun profil/kısıtlarıyla mevcut katalog aramasını çalıştırır; kısa aday bilgisi döndürür. |
| `create_workout_schedule` | Aramada görülmüş, en az 3 farklı `candidate_ids` | Bu aday alt kümesini mevcut Python planlayıcısına verir. Model egzersiz adaylarını seçer; set/süre taslağını mevcut fonksiyon oluşturur. |
| `validate_workout_plan` | Şemaya uyan tam `plan` | Mevcut bağımsız Python doğrulayıcısını sunucunun profil/kısıtlarıyla çalıştırır. |

Her çağrıda araç adı, JSON argümanları ve alanlar kontrol edilir. Ek alanlar reddedilir; dinamik `eval`/import veya modelin istediği başka fonksiyon yürütülmez. Model günleri, günlük süreyi, ortamı, seviyeyi, ekipmanı veya kaçınılan hareketleri araç parametreleriyle değiştiremez. Değiştirilmiş nihai taslak da aynı profil/katalog doğrulamasından geçemez. ID, tarih ve `generated_by` sunucuya aittir. Araçlar kayıt yazmaz; yalnız başarılı son yanıt kaydedilir.

Modele yalnız ana hedef, seviye, seçili günler, günlük süre, ortam, ekipman ve açıkça gönderilen kaçınılan hareket etiketleri ile şemalar/adaylar gönderilir. Ad, tam doğum tarihi, boy/kilo, oturum bilgisi ve serbest not gönderilmez. Sistem prompt'u ayrı `backend/prompts/workout_agent_v2.txt` dosyasıdır; sürüm `workout-agent-v2`. Planlama verisi ayrı `user` mesajında JSON olarak gönderilir. Sunucu yalnız izinli araç adı, doğrulama sonucu, çağrı/deneme sayıları, prompt sürümü ve sabit hata kodlarını `fitagent.agent` logger'ına yazar; anahtar, gövde, model muhakemesi ve kişisel veri loglanmaz.

Döngü en fazla **3 farklı plan taslağını** değerlendirir; aynı taslağın araçta ve nihai yanıtta yeniden doğrulanması yeni taslak sayılmaz. Ayrıca en fazla 3 nihai yanıt, 12 model isteği, 20 araç çağrısı ve 120 saniye bütçesi vardır. HTTP istekleri otomatik tekrar edilmez. Model arama, planlayıcı ve doğrulama araçlarını gerçekten çağırmadan başarı dönemez. Modelin son yanıtı yalnız doğrulanmış `draft_id` içerir. Tam taslak, o agent çağrısının özel belleğinden çözülür; modelin plan gövdesini yeniden yazması gerekmez. Bilinmeyen/başka çalışmaya ait ID reddedilir. Tam plan şema ve bağımsız Python doğrulamasından tekrar geçer; endpoint kaydetmeden hemen önce bir kez daha doğrular. Mobil/API yanıtı tam plan olmaya devam eder. Başarısız Groq isteğinde kural tabanlı moda otomatik geçiş yoktur.

| HTTP / kod | Anlamı |
| --- | --- |
| 503 `groq_not_configured` / `groq_auth_failed` | Anahtar eksik veya sağlayıcı kimlik doğrulaması başarısız. |
| 429 `groq_rate_limited` | Kota veya hız sınırı. |
| 504 `groq_timeout` / `agent_timeout` | İstek veya toplam döngü zaman bütçesi aşıldı. |
| 502 `groq_unavailable` / `groq_invalid_response` | Sağlayıcı/ağ hatası veya bozuk yanıt. Ham sağlayıcı mesajı döndürülmez. |
| 502 `agent_invalid_tool_request` | Bilinmeyen araç, geçersiz argüman, yinelenen çağrı ID'si veya aramada görülmemiş aday. |
| 502 `agent_model_limit` / `agent_tool_limit` | Model/araç çağrı sınırı. |
| 422 `agent_attempt_limit` | Üç deneme içinde uygun plan veya gerekli araç akışı sağlanamadı. |

Swagger ile deneme:

1. `http://localhost:8000/docs` açın; `POST /sessions` ile sentetik demo oturumu oluşturun.
2. Yanıttaki `accessToken` değerini Swagger **Authorize** alanına girin.
3. `PUT /profile` için yukarıdaki sentetik yetişkin profil örneğini gönderin.
4. `POST /plans/generate` gövdesini `{"mode":"groq","avoid_movement_tags":["jump"]}` yapıp çalıştırın. Yanıt `201` ve `generated_by: "llm_agent"` olmalıdır.
5. Dönen ID'yi `GET /plans/{plan_id}` ile aynı oturumdan okuyun. Python modu için açıkça `{"mode":"rule_based"}` gönderin.

```sh
curl -X POST 'http://localhost:8000/plans/generate' \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"mode":"groq","avoid_movement_tags":["jump"]}'
```

Groq isteği Python üretiminden daha uzun sürebilir. Mobil plan servisi merkezi API istemcisi üzerinden yalnız Groq üretimi için 130 saniye timeout kullanır; profil, plan okuma ve kural tabanlı üretim 10 saniyeyi korur. Zaman aşımında sonuç sunucuda kaydedilmiş olabilir; otomatik tekrar yapılmaz.

## Groq testleri: sahte istemci ve canlı bağlantı

Otomatik testler gerçek Groq'a bağlanmaz:

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-test.txt
python -m pytest backend/tests -q
```

`backend/tests/test_agent.py` sahte Groq istemcisiyle gerçek arama → Python planlayıcısı → doğrulayıcı → modele araç sonucu → son doğrulama → SQLite → okuma akışını çalıştırır. Ayrıca bilinmeyen araç, bozuk/izinsiz parametre, sahte ID, süre/ekipman/gün/hedef ihlali, düzeltme denemesi, üç deneme sınırı, toplam model/araç/süre sınırları, eksik anahtar, HTTP hata/kota/timeout eşlemeleri, metadata sahipliği ve hassas veri göndermeme/loglamama sınanır. HTTP adapter testleri `httpx.MockTransport` kullanır; bunlar canlı sağlayıcı testi değildir.

Canlı deneme yalnız örnek yetişkin profiliyle, geçici SQLite'ta çalışır ve gerçek model kotasını kullanır:

```sh
python -m backend.scripts.smoke_groq
```

Komut anahtar yoksa açık `SKIP` mesajı verir. Anahtar varsa gerçek endpoint üzerinden Groq araç döngüsünü, doğrulamayı, kayıt ve geri okumayı kontrol eder; demo DB'sine dokunmaz, token/profil/anahtar yazdırmaz. Bu aşamadaki ortamda `GROQ_API_KEY` bulunmadığı için **canlı Groq bağlantısı doğrulanmadı**. Sahte istemci testleri başarılı olsa da canlı başarı olarak sunulmaz.

Bu aşamanın çalıştırılan kontrolleri: `python -m pytest backend/tests -q` ile **161 test geçti** (36 yeni agent/adapter testi ve önceki 125 test); `EXPO_NO_TELEMETRY=1 npm run lint`, `npm run typecheck`, `python -m pip check` ve `git diff --check` başarılı. Canlı smoke komutu anahtar eksikliği nedeniyle `SKIP` döndü. Starlette TestClient'in gelecekte `httpx2` kullanımına geçişi hakkında bir deprecation warning'i sürüyor; testler bunu gizlemiyor. Mobil cihaz testi bu backend aşamasında yapılmadı.

## Uygulamadan haftalık plan oluşturma ve yeniden açma

Birinci terminal, proje kökü (macOS):

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
# backend/.env yoksa oluşturun; mevcut dosyanın üzerine yazmayın.
test -f backend/.env || cp backend/.env.example backend/.env
python -m backend.app.database
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

İkinci terminal, proje kökü:

```sh
npm ci
# Web/iOS Simulator için; telefonda localhost yerine bilgisayarın LAN IP'sini kullanın.
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://localhost:8000 npm start
```

Expo terminalinde `w` ile web'i açın veya uyumlu Expo Go/development build ile QR kodu tarayın. Telefon örneği: `EXPO_PUBLIC_API_BASE_URL=http://192.168.1.10:8000 npm start`; IP'yi kendi bilgisayarınıza göre değiştirin, telefon ve bilgisayar aynı ağda olsun. Web, iOS Simulator ve Android emulator adresleri yukarıdaki tabloda açıklanmıştır. Adres değişikliği yeni sunucu anlamına gelir; oturum başka sunucuya sessizce taşınmaz.

1. Sentetik yetişkin profili doldurup **Kaydet ve özetimi gör** ile sunucuya kaydedin.
2. Özette **Kural tabanlı** seçili halde **Planımı Oluştur** düğmesine basın. Bu mod Groq anahtarı istemez. İstek gövdesi yalnız `{"mode":"rule_based"}` içerir; profil tekrar gönderilmez.
3. Başarılı yanıttaki ID ile `/plan?id=...` açılır. Ekran `GET /plans/{id}` ve toplu katalog sorgularından günleri, TR/EN ad/açıklamaları, set/tekrar veya süre, dinlenme, ısınma/soğuma ve toplam süreyi gösterir.
4. Uygulamayı/tarayıcıyı kapatıp aynı sunucu adresiyle açın. Ana sayfadan veya özetten **Planımı Gör** seçin. Kayıtlı ID üzerinden GET yapılır; yeni plan üretimi yapılmaz.
5. Dili TR/EN değiştirin. Egzersiz adları ve talimatları katalogdaki o dilin alanından gelir. Kaynak rozeti backend'in `generated_by` alanından **Kural tabanlı** / **AI ile oluşturuldu** olur.

**AI ile oluştur** ayrı bir seçimdir; backend'de Groq ayarı gerektirir. Anahtar veya model çağrısı mobilde bulunmaz. AI hatası kural tabanlı başarıya dönüştürülmez. Mevcut API'de agent açıklaması veya ayrı uyarı alanı yoktur; ekran bunları uydurmaz.

Son plan endpoint'i mevcut olmadığından `lastPlanId`, `fitagent.session.v1` oturum kaydının içine eklenir. Bu kayıt native'de mevcut SecureStore, web'de mevcut localStorage ile saklanır; tam plan cihaz diskine kopyalanmaz. ID sunucu adresi ve oturum token'ıyla aynı kayıttadır. Yeni anonim oturum başlatıldığında eski referans silinir, plan context'i yeniden oluşturulur; eski oturumdan geç gelen yanıt ekranda gösterilmez. Yeni üretim başarısız olursa kayıtlı önceki ID korunur. Backend kaydı başarılı fakat yerel ID yazımı başarısızsa plan açılır ve bağlantının cihazda saklanamadığı açıkça bildirilir.

Boş plan referansı, yüklenme, `404 plan_not_found` ve bağlantı hatası ayrı ekran durumlarıdır. **Tekrar dene** okuma hatasında yalnız GET'i tekrarlar. Üretimde çift basma hem context hem servis tarafından engellenir; ağ hatasında veya zaman aşımında otomatik POST tekrarı yoktur. Son plan ID'si yalnız başarıdan sonra değiştirilir. Oturum süresi biterse mevcut profil kurtarma akışı kullanılır.

### Plan ekranının otomatik kontrolleri

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-test.txt
python -m pytest backend/tests -q
npm test
EXPO_NO_TELEMETRY=1 npm run lint
npm run typecheck

# Gerçek Chrome + HTTP/FastAPI + geçici SQLite. 18765 test portu boş olmalı.
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 \
  npx expo export --platform web --output-dir /private/tmp/fitagent-plan-web
node scripts/smoke-web.mjs /private/tmp/fitagent-plan-web --plans

# İsteğe bağlı native JavaScript/Hermes paketleme kontrolü; cihaz testi değildir.
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 \
  npx expo export --platform ios --platform android --output-dir /private/tmp/fitagent-plan-native
```

Smoke betiği demo DB'sini kullanmaz; kendi sunucularını ve Chrome kullanıcı dizinini oluşturup kapatır. Groq anahtarını test sürecinde boş bırakarak dış model çağrısını engeller. Varsayılan Chrome yolu `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; farklı kurulumda `CHROME_BIN` ayarlanabilir. `--plans` olmadan önceki profil smoke senaryoları çalışır.

Bu mobil ekran aşamasında macOS'ta gerçek headless Chrome, **390×844 mobil görünüm**, gerçek FastAPI ve geçici SQLite ile boş durum, çift basmada tek POST, TR/EN gösterimi, normal tarayıcı kapat/aç ile aynı planı GET üzerinden açma, 404, backend kapalıyken hata, eski ID'nin korunması, backend yeniden açıldıktan sonra manuel GET retry ve AI anahtarı eksikken sahte başarı göstermeme doğrulandı. Ekran görüntüsü `/private/tmp/fitagent-plan-en.png` dosyasına yazılır. **46 Node testi ve 162 backend testi geçti**; lint ve TypeScript kontrolü başarılı. iOS ve Android JavaScript/Hermes export'ları başarılı; bu native derleme veya cihazda çalışma testi değildir. Node testleri ayrıca oturum değişimi, eski yanıtın reddi, ID yazma/silme sıralaması, yerel depolama hatası ve 50'den fazla ID'nin toplu sorgulanmasını kapsar. Gerçek iOS/Android cihazı, native SecureStore kalıcılığı ve canlı Groq üretimi bu ekran aşamasında doğrulanmadı.

Ürün kuralları (tıbbi uygunluk değerlendirmesi değildir):

- Demo 18–100 yaş arası yetişkinler için; backend UTC takvim gününde yaş hesaplar. Doğum tarihi ISO takvim tarihi olmalı.
- Boy 100–250 cm, kilo 30–300 kg (dahil); sayısal ve sonlu.
- İsim en fazla 100 karakter; Unicode harf/işaret, kelimeler arasında boşluk/tire/apostrof. Baştaki/sondaki boşluklar ve tekrarlı boşluklar normalize edilir.
- Ana hedef: `lose_weight`, `build_muscle`, `gain_strength`, `endurance`, `flexibility`, `general_fitness`. Ek hedefler izinli ve benzersiz; ana hedef tekrar edemez.
- Seviye: `beginner`, `intermediate`, `advanced`; günler `mon`–`sun`, 1–7 farklı gün; süre 15/30/45/60 tam sayı dakika.
- Ortam: `home` veya `gym`. Ev ekipmanı: `none`, `dumbbell`, `resistance_band`, `mat`, `kettlebell`, `pull_up_bar`, `bench`, `jump_rope`. `none` diğerleriyle karışamaz; tekrarlar yok. Salon: tam `['gym']`.
- Not isteğe bağlı, en fazla 1000 karakter; güvenilmeyen metin olarak saklanır/gösterilir. Modele veya komut yürütücüsüne gönderilmez.
- Bu kurallar hem frontend'de kullanıcı geri bildirimi için hem backend'de bağımsız doğrulama için bulunur. Yeni aşamalarda iki sözleşmeyi birlikte güncelleyin.

## Antrenman sonucu, haftalık ilerleme ve geçmiş

Her plan ID'si değişmez bir plan sürümüdür. Bir antrenman örneğinin `workout_id` değeri sunucuda `plan_id:day:YYYY-MM-DD` olarak üretilir: örneğin `11111111-1111-4111-8111-111111111111:mon:2026-12-07`. Mobil bu ID'yi **GET /progress yanıtından alır** ve POST yolunda URL encode eder. Aynı sürüm/gün/tarih aynı kimliktir; sonraki pazartesi farklı tarih ve farklı kimliktir. Yeni plan sürümündeki aynı pazartesi de farklı kayıttır. Başka oturumun planına ID bilerek erişilemez.

`POST /workouts/{workout_id}/feedback` gövdesi `status` (`completed` / `skipped`), isteğe bağlı `difficulty` (tam sayı 1–5 veya null), zorunlu boolean `pain_reported` ve en fazla 500 karakter `note` içerir. Tam gövde mevcut sonucu değiştirir; notu temizlemek için boş string, puanı temizlemek için null gönderilir. Tek satır için hem workout ID birincil anahtar hem `(plan_id, day, workout_date)` benzersizlik kuralı vardır; SQLite atomik upsert tekrar gönderimi ve eşzamanlı aynı kayıt isteklerini güncellemeye dönüştürür. İlk `created_at` korunur, `updated_at` yenilenir. Bilinmeyen alanlar ve gövdeden sahip belirleme reddedilir. Ağrı bildirimi yalnız kayıttır; planı, yükü veya tıbbi öneriyi değiştirmez. Bu endpoint Groq çağırmaz.

### Hafta ve tarih kuralları

- Hafta pazartesi başlar, pazar biter. `workout_date` saat içermeyen ISO takvim tarihidir; saat dilimi dönüşümüyle başka güne kaydırılmaz. Planın `mon` günü ilgili haftanın pazartesi tarihini temsil eder. Sonucu başka gün girseniz de kayıt, seçtiğiniz planlı antrenmanın tarihinde kalır; kayıt zamanı ayrıca UTC tutulur.
- API'nin varsayılan haftası ve mobilde ilk seçilen hafta **UTC bugünün tarihinden** hesaplanır. Yerel gece yarısı/hafta sınırı farklı olabilir; ekran bu kuralı belirtir. Kullanıcı önceki/sonraki haftayı açıkça seçebilir. `week_start` verilirse pazartesi ISO tarihi olmalıdır.
- Planın ilk uygulanabilir haftası, UTC `created_at` tarihinin bulunduğu pazartesi–pazar haftasıdır. O ilk haftadaki bütün seçili günler sayılır; oluşturulma gününden önceki günler de o haftanın planlı örnekleridir. Daha eski haftalar sıfır planlı antrenman döndürür. Şablon sonraki haftalarda aynı günlerde tekrar eder. Gelecek hafta için açıkça sonuç girmek de kabul edilir; tarih kendiliğinden bugüne taşınmaz.
- Sonuç verilmeyen antrenman `unmarked` kalır; geçmişte kalınca otomatik atlanmaz. `completion_rate = completed / planned` 0–1 arası sayıdır. `planned == 0` ise null döner ve arayüz **Henüz veri yok** gösterir.
- `GET /progress?plan_id=<id>&week_start=2026-12-07` açık sürümün o haftasını getirir. `plan_id` atlanırsa o haftanın sonuna kadar oluşturulmuş en yeni oturum planı seçilir; sürümler toplanıp payda şişirilmez. Önceki sürümler ID ile okunabilir ve düzeltilebilir.
- `start_date` / `end_date`, geçmişin iki ucu dahil tarih aralığıdır; en fazla 366 gün ve başlangıç ≤ bitiş olmalıdır. Varsayılan geçmiş seçili pazartesiden 56 gün önce başlar, seçili pazar biter. Haftalık sayılar bu geçmiş filtresinden bağımsızdır. Açık `plan_id` geçmişi o sürüme daraltır; atlanırsa geçmiş tüm sahip olunan sürümleri içerir. Sıra tarih azalan, eşitlikte sabit ID artandır.

Örnek API istekleri; `TOKEN` mevcut anonim oturumun token'ıdır:

```sh
# Önce bu yanıttaki workouts listesinden ilgili workout_id değerini alın.
curl -G 'http://localhost:8000/progress' \
  -H "Authorization: Bearer $TOKEN" \
  --data-urlencode 'plan_id=<kayıtlı-plan-id>' \
  --data-urlencode 'week_start=2026-12-07'

curl -X POST 'http://localhost:8000/workouts/<workout_id>/feedback' \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"completed","difficulty":3,"pain_reported":false,"note":"Sentetik demo sonucu."}'

curl -G 'http://localhost:8000/progress' -H "Authorization: Bearer $TOKEN" \
  --data-urlencode 'start_date=2026-12-01' --data-urlencode 'end_date=2026-12-31'
```

Yanıt alanları: `plan_id`, `week_start`, `week_end`, `planned`, `completed`, `skipped`, `unmarked`, `completion_rate`, `workouts`, `history`. Her planlı örnekte tarih, gün, workout ID ve varsa kaydedilmiş `feedback` bulunur. Hatalar mevcut JSON sözleşmesini kullanır: 401 oturum, 404 plan sahipliği/bulunamama, 422 `validation_error` / `invalid_workout_id` / `invalid_workout_date` / `invalid_week_start` / `invalid_date_range`, depolama sorunu 503. `/docs` üzerinden de denenebilir.

HTTP'den bağımsız Python servisi `backend/app/workouts.py:list_workout_history(db, owner, start_date, end_date, plan_id=None)` işlevidir. `owner` doğrulanmış oturumun sunucudaki digest'idir. Sorgu sahip olunan planlarla join yapar; başka oturumun verisini döndürmez. Agent bunu doğrudan serbest tarih/kimlikle çağıramaz; revizyondaki `get_workout_progress` aracı sunucu tarafından sabitlenen aralıkta çağırır ve notları göndermeden özetler.

## Plan değerlendirme ve sürüm kuralları

`POST /plans/{plan_id}/revise` gövdesi atlanabilir veya `{}` olabilir; model/profil/kimlik/tarih alanı kabul edilmez. `get_workout_progress` son **28 UTC takvim gününde**, bugüne kadar gelmiş, yalnız değerlendirilen sürümün günlerini özetler. Tamamlanan, atlanan ve işaretlenmemiş ayrı sayılır. Zorluk puanları ve plan sürümü dahildir; ad, doğum tarihi, boy/kilo, oturum ve serbest notlar gönderilmez. Araç sonucundaki `history_token` nihai model kararında aynen bulunmalıdır; gerçek araç çağrısı yapılmadan karar kabul edilmez.

En az bir puanlı tamamlanmış antrenman veya iki sonuç kaydı değerlendirme için yeterlidir. Yetersiz geçmiş sunucuda `keep / insufficient_history` döndürür. Herhangi bir sahip olunan planda saklanan ağrı bildirimi varsa, tarihinden bağımsız olarak `keep / pain_reported` döner ve model çağrılmaz. Kullanıcı kaydı açıkça düzeltmedikçe bu koruma kendiliğinden kalkmaz. İşlem sırasında gelen yeni ağrı bildirimi de kayıt öncesi kontrol edilir. Bu mesaj tıbbi değerlendirme değildir.

Yeterli geçmişte agent gerçek geçmiş aracını çağırıp `keep` veya `revise` kararı verir. Revizyon sinyali, puanlı bir tamamlanmış antrenmanda 4–5 puan veya en az iki sonuçtan yarısının atlanmış olmasıdır. Bu sinyal yoksa model değişiklik istese bile yeni sürüm oluşturulmaz. Geçerli revizyonda arama, Python planlayıcısı ve doğrulama araçları da gerçekten çalışır. Hedef, günler, seviye, ekipman/ortam, günlük süre ve hareket kısıtları sunucudaki snapshot ile korunur. Model hatası/kota/timeout/geçersiz plan önceki sürümü etkin bırakır; fallback yoktur. Fark yoksa yeni sürüm yoktur. Açıklama modelin serbest yazısından değil `plan_changes` işlevinin eski/yeni gün ve reçete karşılaştırmasından üretilir.

`plan_state` her oturum için tek etkin plan ID'si ve geri bildirim sayacı tutar. `plan_versions` parent bağlantısı, planlama kısıtları ve gerçek farkları tutar; parent için benzersizlik kuralı vardır. CAS kontrolü ve yeni plan/metadata ekleme + etkin plan değişimi **aynı SQLite transaction'ındadır**. Eski plan gövdesi veya antrenmanları silinmez. Aynı parent'a tekrar istek, doğrudan çocuk hâlâ etkinse mevcut sonucu `replayed: true` ile döndürür; başka arşiv planını yeniden değerlendirme 409'dur. Değerlendirme sırasında profil veya geri bildirim değişirse 409 döner; yeniden değerlendirme kullanıcı kararıdır. SQLite yazma transaction'ı model çağrısı boyunca açık tutulmaz.

Mevcut şemaya yalnız `plan_state` ve `plan_versions` tabloları eklendi; uygulama/DB hazırlığı eski oturumun en yeni planını başlangıç etkin plan olarak idempotent bağlar. Yeni üretimler planlama snapshot'ını kaydeder. Eski planlarda snapshot bulunmuyorsa ilk değerlendirmede mevcut profil eski plana karşı doğrulanır ve ancak uyumluysa bu kısıtlar dondurulur. Uyum yoksa `409 profile_changed` ile yeni profil üzerinden açık plan üretimi istenir; bilinmeyen eski ekipman erişimi uydurulmaz. Bu hâlâ tam bir sürümlü migration sistemi değildir; mevcut sütunlar değiştirilmedi.

### Uygulamada deneme

Yukarıdaki backend/Expo kurulum komutları aynen geçerlidir; yeni bağımlılık gerekmez. Backend'i yeniden başlatmak yeni tabloyu ekler. Kural tabanlı modla profil → plan oluştur → plan ekranında **Antrenman takibi** bölümüne gidin. İlgili günün **Sonuç gir** düğmesini açın, **Tamamlandı** veya **Atlandı**, isteğe bağlı puan, ağrı seçeneği ve kısa notu girip **Sonucu kaydet** seçin. Sonucu **Sonucu düzenle** ile güncelleyebilirsiniz. Haftalık sayaçlar ve geçmiş başarılı yanıttan güncellenir; yeniden açılışta SQLite'tan GET ile yüklenir. Dil TR/EN değiştirilebilir.

Kayıt sırasında ikinci gönderim engellenir. Hata olursa bütün form alanları açık kalır ve **Sonucu kaydetmeyi tekrar dene** sunulur. Tekrar gönderim aynı workout ID'yi günceller; yeni kayıt üretmez. Kaydetme sırasında hafta gezinmesi kapanır. Uygulama/oturum değişirse eski oturumdan gelen yanıt reddedilir. Sonuçlar cihaz diskine ayrıca kopyalanmaz.

```sh
source backend/.venv/bin/activate
python -m pytest backend/tests -q
npm test
EXPO_NO_TELEMETRY=1 npm run lint
npm run typecheck

# macOS, gerçek Chrome + geçici FastAPI/SQLite; test portu 18765 boş olmalı.
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 \
  npx expo export --platform web --output-dir /private/tmp/fitagent-tracking-web
node scripts/smoke-web.mjs /private/tmp/fitagent-tracking-web --tracking
```

Bu aşamada **178 backend testi ve 55 Node testi geçti**. Yeni kontroller geçersiz puan/alan, atomik tekrar gönderim (eşzamanlı iki POST dahil), düzeltme, hafta ve plan sürümü ayrımı, sahiplik izolasyonu, tarih aralığı, sıfır planlı haftada null oran, yeniden backend açılışı ve eski tablo/verilerin korunmasını kapsıyor. Lint, TypeScript ve `git diff --check` başarılı. iOS ve Android JavaScript/Hermes export'ları da başarılı; native derleme veya cihaz testi anlamına gelmez.

macOS'ta gerçek headless Chrome'un 390×844 görünümü, gerçek FastAPI ve geçici SQLite ile **planı aç → tamamlandı/puan/ağrı/not kaydet → normal tarayıcı kapat/aç → aynı kayıt ve haftalık oranı gör** akışı geçti. Ek olarak TR/EN, çift basmada tek POST, backend kapalıyken formun korunması, elle retry ile kaydın güncellenmesi, sonraki haftanın işaretlenmemiş kalması ve düzeltmenin reload sonrasında görünmesi doğrulandı. Test sunucusu Groq anahtarını boş tutar; bu akış model çağrısı yapmaz. Ekran görüntüsü `/private/tmp/fitagent-tracking-en.png` dosyasına yazılır. Gerçek iOS/Android cihazı ve native depolama davranışı bu aşamada test edilmedi. Starlette TestClient'in gelecekteki `httpx2` geçişi hakkında mevcut deprecation warning'i sürüyor.

## Testler

Bütün otomatik backend testleri `tmp_path` ile ayrı SQLite dosyası oluşturur; demo DB'sine yazmaz, LLM çağırmaz.

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-test.txt
python -m pytest backend/tests -q
npm test
npm run lint
npm run typecheck
```

- Backend: health/docs, session, CRUD, tekrarlı PUT, geçersiz alanlar, eksik/geçersiz/expired token, iki oturumun ayrımı, token digest, yeniden app/engine oluşturma sonrası kalıcılık, CORS, idempotent DB hazırlığı ve plan üretimi/doğrulaması/oturum sahipliği.
- Frontend Node testleri: Gerçek TS modülleri TypeScript ile yüklenir; DTO/validasyon gerçek, HTTP ve depolama kontrollü test doubles. Ağ/401/404/5xx ayrımı, timeout, saklama hatası, retry, sunucu adresine token bağlama, aynı anda session oluşturma ve çeviriler. Bunlar native SecureStore veya React render testi değildir.
- İsteğe bağlı web smoke: Gerçek headless Chrome, gerçek HTTP/FastAPI, geçici SQLite ve ayrı Chrome kullanıcı dizini; sentetik profil. macOS varsayılan Chrome yolu; başka yerde `CHROME_BIN` ayarlanabilir. Çalıştırma gerçek demo servislerine dokunmaz, 18765 test portunun boş olması gerekir.

```sh
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 npx expo export --platform web --output-dir /private/tmp/fitagent-stage1-web
node scripts/smoke-web.mjs /private/tmp/fitagent-stage1-web
```

Smoke betiği kendi geçici backend/web sunucusunu başlatıp kapatır; token veya profil gövdesini terminale dökmez. Çıktı dizini ve geçici tarayıcı DB'si proje dışında. Native senaryosunu doğrulamaz.

## Doğrulama durumu

6 Aralık 2026 Aşama 1 çalışması:

- `npm ci` lockfile kurulumu tamamlandı; SecureStore Expo'nun SDK uyumlu kurucusuyla eklendi.
- Başlangıçta mevcut şablondaki effect/setState lint hatası ve eksik Expo CSS tip referansları bulundu; düzeltildi.
- Profil/oturum backend testleri ile katalog araması birlikte: 102 test geçti. Starlette TestClient, httpx yerine gelecekte httpx2 kullanımına dair bir deprecation warning veriyor; mevcut testler başarılı, warning gizlenmedi.
- Frontend: 30 Node testi geçti; tarayıcı fetch receiver regresyonu dahil.
- `npm run lint`, `npm run typecheck`, `git diff --check`: Başarılı.
- Web export: Başarılı. Gerçek Chrome/FastAPI/geçici SQLite ile 7 smoke senaryosu geçti: alan hatasını düzeltme, çift basma engeliyle kaydetme/özet, reload restore, normal tarayıcı kapat/aç + dil/oturum kalıcılığı, backend kapalıyken draft korunması, backend restart/retry/güncelleme kalıcılığı ve başlangıç ağ hatasının boş profille karıştırılmaması.
- iOS ve Android JavaScript/Hermes export: Başarılı (`npx expo export --platform ios --platform android --output-dir /private/tmp/fitagent-stage1-native`). Native uygulama derlemesi veya cihaz çalışması anlamına gelmez.
- Veritabanı CLI hazırlığı geçici SQLite dosyasında iki kez çalıştırıldı; kayıtları koruyan idempotent adım geçti. `pip check`: Başarılı.
- Android ve iOS gerçek cihaz/simülatör/derleme testi yapılmadı. Native SecureStore kalıcılığı kodlanmış; cihazda doğrulanmalı.
- `expo install --check`: Offline SDK paket haritasıyla uyumlu çıktı; uzak uyumluluk uç noktasına erişilemediğinden sınırlı kontrol.
- Bağımlılık kurulumu npm audit özetinde 22 bulgu (14 moderate, 7 high, 1 critical) bildirdi. Bu aşamada güvenlik taraması veya otomatik `audit fix`/SDK güncellemesi yapılmadı; bunlar ayrıca değerlendirilmelidir.

Sonraki işler: canlı Groq ve prompt karşılaştırmasının backend anahtarıyla denenmesi; Android/iOS cihaz doğrulaması. Sahte istemci yalnız testlerde kullanılır; ürün modunda sahte Groq başarısı yoktur.

Egzersiz kataloğu ve arama için `python -m pytest backend/tests -q` sonucunda 102 test geçti. Yeni testler: katalog kayıt/alan bütünlüğü, bozuk JSON/şema/ID nedeniyle açılış hatası, açılışta tek okuma, ekipman/konum/seviye/kas/hareket kısıtı, sabit sıralama, limit, boş sonuç, 422 parametre yanıtları ve Swagger şeması. Varsayılan depodaki katalog SQLite test veritabanına kopyalanmadı. Mobilde katalog ekranı ve canlı telefon sorgusu bu aşamada uygulanmadı.

6 Aralık 2026 plan aşaması: 125 backend testi geçti (önceki profil/katalog testleri dahil). Yeni testler planın aynı girdide aynı gün içeriğini üretmesi, 15 dakikalık/eşyalı/ekipmansız/salon profilleri, yetersiz katalog, sahte ID, süre/ekipman/konum/seviye/hareket kısıtı ihlalleri, geçersiz set/tekrar/dinlenme/sıra/gün, geçersiz planın kaydedilmemesi, oturum izolasyonu, eski planın korunması ve backend yeniden açıldığında planın okunmasını kapsar. 6 hedef × 4 süre × 3 ekipman/konum kombinasyonu için ayrıca üretim ve doğrulama kontrolü geçti. `npm run typecheck`, telemetry kapalı `EXPO_NO_TELEMETRY=1 npm run lint` ve `git diff --check` geçti. Normal lint komutu bu sandbox'ta Expo'nun `~/.expo/state.json` telemetry dosyasına yazma izni olmadığı için başlayamadı; aynı lint kontrolü telemetry kapalı çalıştı. TestClient için `httpx` kullanımının gelecekte değişeceğine dair bir Starlette deprecation warning'i sürüyor. Gerçek mobil cihaz testi yapılmadı; mobil plan ekranı bu aşamada eklenmedi.

## Kaynak düzeni

- `backend/app/config.py`, `database.py`, `models.py`: ortam, DB yaşam döngüsü ve oturum/profil tabloları.
- `backend/app/schemas.py`, `auth.py`, `repository.py`, `routes.py`, `errors.py`, `main.py`: DTO doğrulama, Bearer denetimi, kayıt, API, hata sözleşmesi, app factory.
- `backend/data/exercises.json`, `backend/app/exercises.py`, `backend/app/exercise_routes.py`: katalog kaynağı, doğrulama/bağımsız arama ve GET endpoint'i.
- `backend/tests/test_api.py`: izole SQLite testleri.
- `backend/tests/test_exercises.py`: katalog, arama ve HTTP parametre testleri.
- `backend/app/plans.py`, `plan_routes.py`: plan şeması, mevcut Python planlayıcısı/doğrulayıcısı ve oturuma bağlı API.
- `backend/app/groq_client.py`, `workout_agent.py`, `backend/prompts/workout_agent_v2.txt`: Groq HTTP adapter'ı, sınırlı araç döngüsü ve sürümlü prompt.
- `backend/tests/test_agent.py`, `backend/scripts/smoke_groq.py`: sahte istemci testleri ve ayrı canlı deneme komutu.
- `src/services/`: merkezi API, platform session deposu ve profil servisi.
- `src/services/plan-service.ts`, `src/types/workout-plan.ts`: gerçek backend plan sözleşmesi, toplu katalog okuma ve oturuma bağlı son plan ID'si.
- `src/context/plan-context.tsx`, `src/components/fitagent/plan-actions.tsx`, `src/app/plan.tsx`: üretim durumu, özet düğmeleri ve haftalık plan ekranı.
- `backend/app/workouts.py`, `workout_routes.py`, `backend/tests/test_workouts.py`: atomik sonuç kaydı, sahiplik denetimi, tarih aralığı geçmiş servisi ve haftalık ilerleme.
- `src/services/workout-service.ts`, `src/types/workout-feedback.ts`, `src/components/fitagent/workout-tracking.tsx`, `tests/workout.test.mjs`: antrenman takibi, tarihler, form ve kayıt/okuma kontrolleri.
- `backend/app/revisions.py`, `plan_versions.py`, `backend/prompts/workout_revision_v2.txt`: geçmiş özetleme aracı, revision kararı, atomik sürüm kaydı ve gerçek farklar.
- `src/components/fitagent/plan-revision.tsx`, `src/types/plan-revision.ts`, `tests/revision.test.mjs`: kullanıcı eylemiyle değerlendirme, sonuç, önceki plan erişimi ve servis testleri.
- `backend/scripts/lesson_demo.py`, `compare_prompts.py`, `backend/fixtures/demo_profiles.json`, `docs/`: kontrollü ders akışı ve kişisel veri içermeyen kanıtlar.
- `src/types/profile-api.ts`, `src/utils/profile-dto.ts`: form/API sınırı.
- `src/context/profile-context.tsx`, `src/components/fitagent/profile-gate.tsx`: kaydetme/restore ve loading/retry.
- `tests/profile.test.mjs`, `scripts/test-loader.mjs`, `scripts/smoke-web.mjs`: frontend ve web doğrulaması.

`npm run reset-project` kurulum komutu değildir; mevcut `src/` ve `scripts/` kodlarını taşır/siler. Bu görevde çalıştırılmadı. Uzak depoya push yapılmadı.
