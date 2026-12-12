# FitAgent

Kişiye özel haftalık antrenman planı, antrenman takibi ve geri bildirime göre plan değerlendirmesi.

[Hızlı Başlat](#hızlı-başlat) · [Mac kurulumu](#5-macte-ilk-kurulum-ve-başlatma) · [Kullanım](#6-uygulamayı-adım-adım-kullan) · [Doğrulama durumu](#8-ders-demosu-ve-doğrulama-durumu)

**Güncel durum:** Son aday/token bütçesi ve aşamaya özel araç değişiklikleri henüz test edilmedi. Önceki canlı Groq başarısı ve test sayıları bu değişikliklerden önceki koda aittir. Bu README hazırlanırken bağımlılık kurulmadı, uygulama/test çalıştırılmadı ve canlı Groq isteği gönderilmedi.

## 1. FitAgent nedir?

FitAgent, “Hedefime, zamanıma ve elimdeki ekipmana uygun olarak haftanın hangi günlerinde ne yapabilirim?” sorusuna bir başlangıç planı sunan mobil uygulamadır. **Introduction to Agent AI** ve **Prompt Engineering** dersleri için hazırlanmıştır; bilgisayarda yerel backend ve Expo arayüzüyle demo yapılabilir. Backend, mobil uygulamanın veri ve plan işlemlerini yapan Python sunucusudur.

Plan; ana hedef, başlangıç/orta/ileri seviye, seçili günler, günlük 15/30/45/60 dakika, ev/salon ve bildirilen ekipmana göre hazırlanır. Isınma, soğuma, hareket ve dinlenme süreleri günlük sınıra dahildir. Hedef, ekipman veya hareket kısıtını geçersiz kılamaz. Uygun hareket yoksa kısıtları genişletmek yerine hata döner.

Profilde ek hedefler ve serbest not da saklanır; mevcut planlama araçları ana hedefi kullanır. Serbest not otomatik hareket kısıtına çevrilmez ve modele gönderilmez. Salon seçimi, bütün salon ekipmanlarına erişim sayılmaz: mevcut salon profili ekipmanları tek tek bildirmediğinden plan yalnız ekipmansız hareketleri kullanır. Uygulama tıbbi değerlendirme veya sonuç garantisi sunmaz.

## 2. Uygulama neler yapar?

- Profil oluşturur, düzenler ve SQLite'a kalıcı olarak kaydeder.
- UTF-8 JSON dosyasındaki **53 egzersizi** ortam, ekipman, seviye, kas ve hareket kısıtlarına göre filtreler. Katalog SQLite'a kopyalanmaz.
- **Kural tabanlı** veya **AI ile oluştur** seçenekleriyle haftalık plan üretir.
- **Haftalık Plan** ekranında günleri, egzersizlerin Türkçe/İngilizce ad ve açıklamalarını, setleri, tekrar/süreyi, dinlenmeyi ve toplam süre tahminini gösterir.
- Antrenmanları **Tamamlandı** / **Atlandı** olarak kaydeder; isteğe bağlı 1–5 zorluk puanı, ağrı/rahatsızlık bildirimi ve kısa not alır. Sonuç tekrar düzenlenebilir.
- **Haftalık ilerleme** ve **Antrenman geçmişi** gösterir; sonuç girilmeyeni kendiliğinden atlandı saymaz.
- **Planımı Değerlendir** ile geçmişe göre planı korur veya doğrulanmış yeni sürüm oluşturur. Gerçek farkları ve önceki sürüme erişimi gösterir.
- TR/EN dil seçimi sağlar. Yeniden açılışta aynı oturumun profili, plan bağlantısı ve sunucudaki geçmişi yüklenir.

Hesap/parola girişi yerine anonim demo oturumu kullanılır. Oturum varsayılan 30 gün geçerlidir; token native uygulamada SecureStore, web'de localStorage içinde saklanır. Backend yalnız token özetini saklar. Tarayıcı verisi silinir, oturum değişir veya sona ererse eski kayıtlara otomatik erişim beklenmemelidir. Cihazlar arası hesap eşitleme yoktur.

## 3. Hangi diller ve teknolojiler kullanıldı?

| Teknoloji | Türü | Projedeki görevi |
| --- | --- | --- |
| TypeScript | Programlama dili | Mobil/web ekranları, form ve API servisleri |
| Python | Programlama dili | Backend, arama, planlama, doğrulama ve agent araçları |
| React Native 0.86 | Arayüz kütüphanesi | Ortak mobil arayüz bileşenleri |
| Expo SDK 57 | Uygulama geliştirme araçları/framework | Geliştirme sunucusu, platform modülleri ve web çalıştırma |
| Expo Router | Ekran yönlendirme kütüphanesi | `src/app/` dosyalarından ekran geçişleri |
| FastAPI | Python API framework'ü | HTTP adresleri ve Swagger `/docs` arayüzü |
| Pydantic | Veri doğrulama kütüphanesi | Profil, katalog, araç parametresi ve plan şemaları |
| SQLAlchemy | Veritabanı erişim kütüphanesi (ORM) | Python modelleriyle SQLite okuma/yazma |
| Uvicorn | ASGI sunucusu | FastAPI uygulamasını çalıştırma |
| SQLite | Dosya tabanlı veritabanı | Oturum, profil, plan sürümleri ve antrenman sonuçları |
| JSON | Veri biçimi | Tek kaynak egzersiz kataloğu ve API/araç mesajları |
| Groq API | Bulut model sağlayıcısının API'si | Backend'den LLM'ye bağlantı; istemci `httpx` kullanır |
| `openai/gpt-oss-20b` | Varsayılan LLM model kimliği | Groq üzerinde araç seçimi ve plan değerlendirme; `GROQ_MODEL` ile ayarlanır |

Groq bir programlama dili veya veritabanı değildir. Model adı `openai/` ile başlasa da bu uygulama istekleri Groq'a gönderir; mobilde doğrudan model bağlantısı yoktur.

## 4. Sistem nasıl çalışır?

### Plan üretimi

```text
Mobil profil → FastAPI /profile → SQLite'ta kayıtlı profil
  → uygun egzersiz araması → Python planlayıcısı
  → bağımsız Python doğrulaması → SQLite → Haftalık Plan ekranı
```

**Kural tabanlı mod**, arama ve planlamayı doğrudan Python kurallarıyla yapar; dış model çağırmaz. API'de `mode: "rule_based"`, sonuçta `generated_by: "rule_based"` kullanılır.

**Groq modu**, kayıtlı profilin yalnız gerekli planlama alanlarını modele verir. Model `search_exercises` → `create_workout_schedule` → `validate_workout_plan` araçlarını ister. Backend izinli araç adını ve parametrelerini denetler, gerçek Python fonksiyonunu çalıştırır, sonucu eşleşen `tool_call_id` ile modele geri gönderir. Sonuçta `generated_by: "llm_agent"` bulunur. Groq başarısız olduğunda otomatik kural tabanlı plana geçilmez; kullanıcı bu modu ayrıca seçebilir.

**`draft_id`**, bellekte tutulan tam taslağın yalnız ilgili agent çalışmasına ait kimliğidir. Model tam haftalık planı yeniden yazmaz; doğrulama aracına ve final yanıta bu ID'yi verir. Bilinmeyen veya başka çalışmadan gelen ID reddedilir. Sunucu seçilen tam taslağı yeniden doğrular; endpoint kaydetmeden hemen önce bağımsız doğrulamayı tekrar yapar. Mobil API yanıtında tam planı almaya devam eder.

### Güncel token azaltma yaklaşımı

Token, modelin metni işlerken kullandığı birimdir. Güncel kodda:

- Python önce kesin uygunluk filtrelerini uygular. Ardından varsayılan en fazla **12 aday**, birincil kas grubu dengesi, yeni kas kapsamı ve hareket türü dikkate alınarak seçilir; eşitlikte mevcut hedef/ID sırası kullanılır.
- Modele adayların yalnız ID, kas grupları ve egzersiz türü gider. Tam katalog, ad/açıklamalar, ekipman ayrıntıları ve hareket etiketleri tekrar gönderilmez; uygunluk sunucuda denetlenir.
- Planlama sonucu yalnız `draft_id` ve günlerin süre/set/egzersiz sayıları ile benzersiz egzersiz ID'lerini içeren kısa özettir. Tam taslak, reçeteler ve tam plan şeması sunucuda kalır. Revizyonda da eski planın kısa özeti gönderilir.
- Her istekte yalnız o aşamada kullanılabilecek araç sunulur. Başarılı doğrulamadan sonraki final isteğinde araç şeması gönderilmez. Doğrulama sonucu başarı veya kısa hata kodlarıdır.
- Çıktı bütçeleri aşamaya göre ayarlanır. `finish_reason=length` durumunda `groq_output_truncated` hatasıyla durulur; kesilmiş sonuç kaydedilmez. HTTP retry veya sessiz fallback yoktur.

Bu son değişikliklerin token tasarrufu ve yeni bütçelerin yeterliliği ölçülmedi; yeni kod için başarılı test/canlı çalışma iddiası yoktur.

### Geri bildirim ve revizyon

```text
Sonuç kaydet → SQLite geçmişi
  → kullanıcı “Planımı Değerlendir” der
  → get_workout_progress → keep / revise
  → gerekiyorsa arama + planlama + doğrulama
  → bağımsız son kontrol → yeni sürümü atomik kaydet, eskisini koru
```

Sonuç kaydetmek Groq'u kendiliğinden çağırmaz. Geçmiş aracı sunucunun belirlediği **son 28 UTC takvim gününü**, yalnız değerlendirilen sürüm için ve bugüne kadar olan planlı günleri özetler. Tamamlanan/atlanan/işaretlenmeyen ayrılır; zorluk puanları kullanılır. Serbest profil ve antrenman notları, ad, tam doğum tarihi ve oturum token'ı modele gönderilmez.

Puanlı bir tamamlanmış antrenman veya iki sonuç kaydı yoksa plan korunur. Kaydedilmiş ağrı bildirimi varsa otomatik revizyon sunucuda durdurulur. Yeterli geçmişte model gerçek geçmiş aracını çağırır ve `keep`/`revise` kararı verir; değişiklik gerekmiyorsa yeni sürüm oluşturulmaz. Hedef, günler, süre, ekipman ve hareket kısıtları değiştirilemez. Hata veya geçersiz taslak mevcut planı korur. Yeni sürüm ve etkin plan değişikliği tek veritabanı işlemiyle yapılır; eski plan ve sonuçları silinmez. Açıklama, iki planın gerçek farklarından üretilir.

Hafta pazartesi başlar; varsayılan hafta UTC tarihine göre seçilir. Antrenman tarihi saat içermeyen `YYYY-MM-DD` biçimindedir. `workout_id`, `plan_id:day:YYYY-MM-DD` biçiminde sunucuda üretilir ve mobil uygulama bunu `/progress` yanıtından alır. Aynı günün farklı haftaları ayrı kayıttır; aynı ID'ye tekrar gönderim mevcut sonucu günceller. Tamamlanma oranı tamamlanan/planlanan; planlanan sıfırsa `null` ve ekranda **Henüz veri yok** olur.

### Kavramı kodda bulma

| Kavram | Dosya / fonksiyon |
| --- | --- |
| Profil ve oturum | `src/context/profile-context.tsx`, `src/services/profile-service.ts`; `backend/app/routes.py`, `auth.py:current_session` |
| Merkezi API ve son plan bağlantısı | `src/services/api-client.ts`, `plan-service.ts`; `src/context/plan-context.tsx` |
| Katalog ve kesin filtreler | `backend/data/exercises.json`; `exercises.py:load_catalog`, `search_exercises` |
| Kural tabanlı planlayıcı ve bağımsız doğrulayıcı | `backend/app/plans.py:create_workout_schedule`, `validate_workout_plan` |
| Groq bağlantısı ve kesilme kontrolü | `backend/app/groq_client.py:GroqClient.complete` |
| Agent döngüsü, aday dengesi, kısa özet | `backend/app/workout_agent.py:generate_agent_plan`, `diverse_candidates`, `plan_summary`, `tool_schemas` |
| Kayıttan önce son doğrulama | `backend/app/plan_routes.py:generate_plan` |
| Sonuç kaydı ve Python geçmiş servisi | `backend/app/workouts.py:save_feedback`, `list_workout_history`, `get_progress` |
| Geçmiş aracı, revizyon ve gerçek farklar | `backend/app/revisions.py:get_workout_progress`, `revise_plan`, `plan_changes` |
| Sürüm ve etkin plan kaydı | `backend/app/plan_versions.py`; `backend/app/models.py` |
| Haftalık ekran, takip ve değerlendirme | `src/app/plan.tsx`; `src/components/fitagent/workout-tracking.tsx`, `plan-revision.tsx` |
| Promptlar ve bütçe ayarları | `backend/prompts/workout_*_v2.txt`; `backend/app/config.py:Settings` |

### Ana klasörler

| Konum | Görevi |
| --- | --- |
| `src/app/` | Açılış, profil, özet ve haftalık plan ekranları / Expo Router |
| `src/components/`, `src/context/` | Ortak arayüzler ve profil/plan/dil durum yönetimi |
| `src/services/`, `src/types/`, `src/i18n/` | API ve oturum saklama, TypeScript veri tipleri, TR/EN çeviriler |
| `backend/app/` | FastAPI, veri modelleri, Python araçları ve Groq istemcisi |
| `backend/data/` | JSON katalog ve varsayılan `fitagent.sqlite3` veritabanı |
| `backend/prompts/`, `backend/fixtures/` | Sistem promptları ve sentetik demo profilleri |
| `backend/tests/`, `tests/`, `scripts/`, `backend/scripts/` | Backend/servis testleri ve demo yardımcıları |
| `docs/` | Tarihli doğrulama raporları ve güvenli kanıt kayıtları |

### Önemli API adresleri

Backend varsayılan adresi `http://localhost:8000` olur. API, uygulamalar arasında JSON veri alışverişi yapan arayüzdür.

| Yöntem / adres | Görevi | Oturum gerekir mi? |
| --- | --- | --- |
| `GET /health` | Backend ve SQLite bağlantısı | Hayır |
| `GET /docs` | Swagger üzerinden API deneme | Hayır; korumalı işlemlerde token gerekir |
| `POST /sessions` | Anonim demo oturumu oluşturma | Hayır |
| `GET /profile`, `PUT /profile`, `DELETE /profile` | Oturumun profilini okuma/kaydetme/silme | Evet |
| `GET /exercises` | Katalog filtreleme, toplu ID sorgusu | Hayır |
| `POST /plans/generate` | Kayıtlı profilden plan üretme ve kaydetme | Evet |
| `GET /plans/{plan_id}` | Sahip olunan planı okuma | Evet |
| `GET /plans/{plan_id}/version` | Etkin sürüm ve önceki sürüm bilgisi | Evet |
| `POST /workouts/{workout_id}/feedback` | Sonuç kaydetme/güncelleme | Evet |
| `GET /progress` | Haftalık özet ve tarih aralığında geçmiş | Evet |
| `POST /plans/{plan_id}/revise` | Güncel planı değerlendirme | Evet |

Swagger'da önce `POST /sessions` çalıştırılır; dönen `accessToken`, **Authorize** alanına girilir. Ardından `PUT /profile` ve plan işlemleri denenebilir. Plan üretme gövdesi `{"mode":"rule_based"}` veya `{"mode":"groq"}` olabilir; profil tekrar gönderilmez. API ayrıca açık `avoid_movement_tags` listesini kabul eder; mobil formun serbest notu bu listeyi doldurmaz.

`/exercises` için `location`, `level`, `equipment`, `muscle_groups`, `avoid_movement_tags`, `goal`, `limit`, `ids` kullanılabilir. Çoklu değerler aynı parametre tekrarlanarak gönderilir: `/exercises?location=home&equipment=dumbbell&equipment=mat&limit=12`. `equipment` atlanırsa ekipman filtresi uygulanmaz; açık ekipmansız sorgu `equipment=none` kullanır. Geçerli ama eşleşmeyen sorgu 200 ve boş liste döndürür. `/progress` için isteğe bağlı `plan_id`, pazartesi tarihi olan `week_start` ve geçmişi sınırlayan `start_date`/`end_date` kullanılır.

## 5. Mac'te ilk kurulum ve başlatma

### Gerekenler

- **Node.js 22.18 veya daha yeni 22.x** bu rehber için uygun seçimdir. `package.json` bir Node/npm sürümü sabitlemez; `package-lock.json` içindeki React Native gereksinimi 22.x için en az 22.13.0'dır. npm, Node ile gelen paket yöneticisidir; bu proje `package-lock.json` ve `npm ci` kullanır.
- **Python 3.11+**: mevcut FastAPI ve Uvicorn bağımlılıklarının alt sınırıdır. Önceki backend doğrulaması Python 3.13 üzerinde yapılmıştır.
- Proje klasörü bilgisayarda bulunmalı. Web demosu için tarayıcı yeterlidir; telefon adımları ayrıca aşağıdadır.

**İlk kurulum, Terminal 1 — proje kökü.** `/projenin/bulundugu/fitagent-main` örneğini kendi klasörünüzün yoluyla değiştirin; `package.json` bu klasörde olmalıdır. Aşağıdaki ortam komutları mevcut dosyaların üzerine yazmaz:

```sh
cd /projenin/bulundugu/fitagent-main
node --version
npm --version
python3 --version
# Sanal ortam yoksa oluştur:
test -d backend/.venv || python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
npm ci
test -f backend/.env || cp backend/.env.example backend/.env
test -f .env || cp .env.example .env
python -m backend.app.database
```

`backend/.venv/`, Python ve kurulu paketleri içeren **sanal ortam klasörüdür**. `backend/.env`, backend ayarlarını içeren **metin dosyasıdır**; `.venv` içine konmaz. Proje kökündeki `.env` ise Expo'nun herkese açık API adresini içerir. Bunlar farklı dosyalardır.

SQLite ayrıca kurulacak bir sunucu istemez. `python -m backend.app.database` gerekli tabloları hazırlar; backend açılışı da aynı hazırlığı yapar. Varsayılan dosya `backend/data/fitagent.sqlite3` olur. Hazırlık mevcut tabloları ve kayıtları korur; mevcut sütunları dönüştüren tam bir migration sistemi değildir. Bu rehberde komutlar daima proje kökünden çalışır.

### Groq ayarları (AI kullanacaksanız)

[Groq Console → API Keys](https://console.groq.com/keys) sayfasında hesabınıza girip anahtar oluşturun. **Yalnız yerel editörde `backend/.env` dosyasını** açın; `backend/.env.example` ile aynı klasördedir. Örnekteki yorumlu `# GROQ_API_KEY=` satırını etkinleştirerek veya eksikse satır ekleyerek ayarlayın:

```dotenv
GROQ_API_KEY=BURAYA_KENDI_GROQ_ANAHTARINIZ
GROQ_MODEL=openai/gpt-oss-20b
GROQ_TIMEOUT_SECONDS=20
```

Gerçek anahtar varsa üzerine örnek değeri yazmayın. Anahtarı terminale, örnek dosyaya, Git'e veya kök `.env` içindeki `EXPO_PUBLIC_` değişkenlerine koymayın. Bu rehber anahtar değerini okumaz veya doğrulamaz. Ayar değişince backend'i yeniden başlatın. Anahtarsız **Kural tabanlı** plan oluşturulabilir; plan değerlendirme yeterli geçmiş varsa Groq gerektirir.

Güncel isteğe bağlı ayarlar `backend/.env.example` ve `backend/app/config.py` içinde bulunur. Eksik ayarlar aşağıdaki varsayılanları alır:

| Ayar | Varsayılan | Görevi |
| --- | --- | --- |
| `GROQ_CANDIDATE_LIMIT` | `12` | Modele gönderilen en fazla aday; 3–50 |
| `GROQ_SEARCH_TOKENS` | `1024` | Arama aracı isteği üretirken çıktı bütçesi |
| `GROQ_SCHEDULE_TOKENS` | `2048` | Planlama aracı isteği üretirken çıktı bütçesi |
| `GROQ_VALIDATE_TOKENS` | `1024` | Doğrulama aracı isteği üretirken çıktı bütçesi |
| `GROQ_HISTORY_TOKENS` | `512` | Geçmiş aracı isteği üretirken çıktı bütçesi |
| `GROQ_FINAL_TOKENS` | `512` | Araçsız final yanıtının bütçesi |
| `CORS_ORIGINS` | `http://localhost:8081,http://127.0.0.1:8081` | Web arayüzünün izinli adresleri |
| `SESSION_DAYS` | `30` | Anonim oturumun geçerlilik süresi |
| `DATABASE_URL` | `backend/data/fitagent.sqlite3` dosyasına SQLite URL'si | Özel veritabanı konumu; örnek dosyadaki yorumlu satıra bakın |

Çıktı bütçeleri 128–8192 aralığında ayarlanabilir; modelin muhakeme tokenları da bütçeyi tüketebilir. Daha küçük bütçelerin güncel model akışında yeterli olduğu henüz doğrulanmadı. Varsayılan model değiştirilmedi.

### Sonraki çalıştırmalar: backend

**Terminal 1 — proje kökü.** İlk kurulum bittikten sonra her açılışta paketleri yeniden kurmanız gerekmez:

```sh
cd /projenin/bulundugu/fitagent-main
source backend/.venv/bin/activate
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Bu terminal açık kalır. Backend'i durdurmak için `Ctrl+C` kullanın.

**Terminal 2 — proje kökü; Expo'dan önce sağlık kontrolü:**

```sh
cd /projenin/bulundugu/fitagent-main
curl --fail http://127.0.0.1:8000/health
```

Beklenen yanıt `{"status":"ok"}`. Bu, backend ve veritabanını kontrol eder; **Groq anahtarını veya kotasını doğrulamaz**. Swagger: [http://localhost:8000/docs](http://localhost:8000/docs).

### Sonraki çalıştırmalar: Expo ve web

**Terminal 2 — proje kökü; sağlık kontrolü başarılıysa:**

```sh
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://localhost:8000 npm start
```

Expo terminalinde **`w`** tuşuna basarak web arayüzünü açın. Terminalin gösterdiği adresi kullanın; varsayılan port 8081'dir. **İki terminal de açık kalmalıdır.** Expo'yu da `Ctrl+C` ile durdurabilirsiniz. API adresi değiştiğinde Expo'yu yeniden başlatın ve uygulamayı tam yeniden yükleyin.

Kök `.env.example` aynı `EXPO_PUBLIC_API_BASE_URL` ayarını içerir. `npm run reset-project` kurulum/başlatma komutu değildir; kaynak dosyalarını taşıyan/silen şablon sıfırlama aracıdır.

### Fiziksel telefon (ayrı doğrulama gerekir)

Bu projede fiziksel iOS/Android akışı henüz doğrulanmadı. Aşağıdaki adımlar [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/) ve [Expo cihaz kurulum rehberi](https://docs.expo.dev/get-started/set-up-your-environment/) esas alınarak yazıldı:

1. Mac ve telefonu aynı Wi-Fi ağına bağlayın. Backend Terminal 1'de `--host 0.0.0.0` ile açık kalsın.
2. Mac'in Wi-Fi yerel IP adresini Sistem Ayarları → Ağ bölümünden bulun. `ipconfig getifaddr en0` da kullanılabilir; ağ arayüzü her Mac'te `en0` olmayabilir.
3. Telefon tarayıcısında `http://MAC_IP_ADRESI:8000/health` açın. Örneğin `http://192.168.1.10:8000/health`. Önce bu bağlantı çalışmalıdır; telefonda `localhost` telefonun kendisidir.
4. Terminal 2'de aşağıdaki örnek IP'yi gerçek Mac IP'siyle değiştirin; Expo açıksa önce `Ctrl+C` ile durdurun.
5. Expo SDK 57 ile uyumlu Expo Go uygulamasında QR kodunu açın. Fiziksel iOS için güncel Expo rehberi, Expo CLI ve Expo Go'da aynı Expo hesabıyla giriş ister. Gerekirse proje kökünde `npx expo login` kullanın; [başlatma rehberine](https://docs.expo.dev/get-started/start-developing/) bakın.

**Terminal 2 — proje kökü, telefon için Expo:**

```sh
FITAGENT_LAN_IP=192.168.1.10
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npm start -- --lan
```

Expo Go sürümü uyumlu değilse yerel bir **development build** (geliştirme araçları içeren uygulama derlemesi) gerekir. `expo-dev-client` şu an bağımlılıklarda yoktur. Aşağıdaki alternatif kurulum bağımlılık/native derleme oluşturur; temel web demosu için gerekmez ve bu projede cihaz üzerinde doğrulanmadı. iOS için Xcode ve cihaz imzalama; Android için Android Studio/SDK ve bağlı cihaz hazırlığı gerekir.

**İsteğe bağlı, Terminal 2 — proje kökü; Expo durdurulmuşken, tek platform seçin:**

```sh
npx expo install expo-dev-client
FITAGENT_LAN_IP=192.168.1.10
EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo run:ios --device
# Android seçtiyseniz üstteki run:ios yerine:
# EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo run:android --device
```

Sonraki açılışta kurulu development build için Terminal 2'de `EXPO_PUBLIC_API_BASE_URL="http://${FITAGENT_LAN_IP}:8000" npx expo start --dev-client --lan` kullanılır. `ios/` ve `android/` klasörleri araçlarca üretilir; elle oluşturulmaz. Bu README görevi hiçbir kurulum veya derleme yapmadı.

## 6. Uygulamayı adım adım kullan

1. Açılış ekranında **Profilimi oluştur →** seçin. Ad, yetişkin doğum tarihi, boy/kilo ve ana hedefi doldurun. Demo için `backend/fixtures/demo_profiles.json` içindeki sentetik `home_dumbbell_mat_45` profili örnek alınabilir: Demo User, 1990-04-15, 175,5 cm, 72,5 kg; ana hedef **Aktif kalma / genel fitness**.
2. **Başlangıç**, **Ev**, **Dambıl** ve **Egzersiz matı**, **Pazartesi / Çarşamba / Cuma**, **45 dakika** seçin. **Kaydet ve özetimi gör →** ile sunucuya kaydedin. Özetin altındaki **Profilimi düzenle** ile tercihler değiştirilebilir.
3. Özette **Plan üretim yöntemi** bölümünde **Kural tabanlı** veya **AI ile oluştur** seçin; ardından **Planımı Oluştur** düğmesine basın. İstek sürerken düğme kapanır. AI seçeneği Groq anahtarı ve kota gerektirir; hatada kural tabanlı başarı gösterilmez.
4. Başarılı üretimde **Haftalık Plan** açılır. Kaynak rozeti **Kural tabanlı** veya **AI ile oluşturuldu** der. Gün kartlarında ısınma, soğuma, set × tekrar/süre, dinlenme ve tahmini toplam süre bulunur. Dil seçiciden TR/EN değiştirildiğinde katalog ad/açıklamaları da değişir.
5. Aynı ekrandaki **Antrenman takibi** bölümünde **Sonuç gir: Pazartesi** seçin. **Tamamlandı**, örneğin **5 / 5**, ağrı bildirimi kapalı ve isterseniz kısa bir not seçip **Sonucu kaydet** deyin. Çarşamba için **Sonuç gir: Çarşamba → Atlandı → Sonucu kaydet** yapın. Kaydı **Sonucu düzenle: …** ile tekrar açabilirsiniz. Hata olursa form korunur ve **Sonucu kaydetmeyi tekrar dene** sunulur.
6. **Haftalık ilerleme** bölümünde planlanan/tamamlanan/atlanan/işaretlenmeyen sayılarını ve oranı görün. Üç günlük bu planda bir tamamlandı, bir atlandı sonucu %33 tamamlanma verir; üçüncü gün işaretlenmemiş kalır. **Önceki hafta / Sonraki hafta** ile haftayı değiştirin; **Antrenman geçmişi** aynı planın seçili hafta ve önceki sekiz haftasındaki kayıtlarını gösterir.
7. **Plan değerlendirmesi → Planımı Değerlendir** seçin. Kayıt saklamak bu işlemi otomatik başlatmaz. **Planın değişmedi.** mesajıyla gerekçe veya **Yeni plan sürümü oluşturuldu.** mesajıyla gerçek farklar görünebilir. Ağrı/yetersiz geçmişte plan korunur. Henüz gelmemiş günlerin sonuçları agent değerlendirmesine alınmadığından demo tarihine göre yeterlilik değişebilir.
8. Yeni sürüm oluşursa **Yeni planı aç** deyin. Yeni sürümde **Önceki planı görüntüle** ile eski plana ve onun sonuçlarına dönün. Eski sürümde **Etkin planı aç** bulunur. Hata halinde eski plan erişilebilir kalır.
9. Uygulamayı kapatıp yeniden açın. Aynı oturumda **Kayıtlı profilimi gör →** veya **Planımı Gör** ile devam edin; plan yeniden üretilmez. Sunucuda kayıtlı plan ve geçmiş GET istekleriyle gelir. Son plan ID'si oturuma ve backend adresine bağlı cihaz kaydında tutulur; mevcut bir “son plan” endpoint'i yoktur. Başarısız yeni üretim önceki plan bağlantısını silmez.

## 7. Sık karşılaşılan sorunlar

| Belirti | Kontrol | Çözüm |
| --- | --- | --- |
| `/health` açılmıyor | Terminal 1'de hata var mı, proje kökünde misiniz? | Venv'i etkinleştirip Uvicorn'u tekrar başlatın; host/port ve SQLite dosyasına erişimi kontrol edin. |
| `Address already in use`, port 8000 dolu | `lsof -nP -iTCP:8000 -sTCP:LISTEN` ile dinleyen süreci görün. | Kendi eski backend terminalinizi `Ctrl+C` ile kapatın. Bilinmeyen süreci gelişigüzel sonlandırmayın; farklı port seçerseniz Expo API adresini de değiştirin. |
| Arayüz backend'e bağlanamıyor | Önce `/health`, sonra `EXPO_PUBLIC_API_BASE_URL` ve Expo terminali | Doğru backend adresiyle Expo'yu yeniden başlatıp tam reload yapın. Web başka origin/portta açıldıysa backend `CORS_ORIGINS` listesine bu tam adresi ekleyip backend'i yeniden başlatın. |
| Expo'da `w` ile web açılmıyor | Terminal hata metni, Node sürümü ve `npm ci` tamamlandı mı? | Kurulum adımını tamamlayıp `npm run web` ile doğrudan web başlangıcını deneyin veya terminal URL'sini elle açın. Bu alternatif bu README görevinde çalıştırılmadı. |
| Groq yapılandırılmamış / anahtar eksik | Dosya `backend/.env` mi; satır `GROQ_API_KEY` mi ve yorum işareti kaldırıldı mı? | Anahtarı yalnız bu dosyada yerel editörde düzenleyip backend'i yeniden başlatın; kök `.env` ve `.venv` içine koymayın. Anahtar değerini loglamayın. |
| HTTP 429 / AI kullanım sınırı | Groq Console kullanım/kota ekranı; güvenli hata kodu | Peş peşe tekrar basmayın; varsa bekleme süresine uyun. Kullanıcı seçimiyle **Kural tabanlı → Planımı Oluştur** kullanın. Önceki TPM 8000 bulgusu hesaba/koşuya aittir; `/health` Groq'u doğrulamaz. |
| `groq_output_truncated` / AI yanıtı kesildi | Güncel aşama bütçeleri çok küçük olabilir; yeterlilik henüz test edilmedi. | Plan kaydedilmez; mevcut planı koruyun. Sonraki kontrollü doğrulamada ilgili `GROQ_*_TOKENS` ayarını gözden geçirin; otomatik retry yoktur. |
| Telefonda `localhost` çalışmıyor | Telefon tarayıcısından Mac'in LAN IP'si ile `/health` açılıyor mu? | API adresinde Mac IP'sini kullanın; aynı Wi-Fi, backend `0.0.0.0`, macOS güvenlik duvarı ve ağ istemci izolasyonunu kontrol edin. Expo tüneli backend'i kendiliğinden dışarı açmaz. |

## 8. Ders demosu ve doğrulama durumu

### Sınıfta kısa senaryo

1. İki terminali açın; `/health` ve uygulamayı gösterin.
2. Yukarıdaki sentetik profili kaydedin; önce kural tabanlı planla üç günün ve ekipman/süre kurallarının sonucunu gösterin.
3. Bir antrenmanı tamamlandı/5 puan, diğerini atlandı kaydedin. Haftalık sayaçları ve uygulama yeniden açıldığında kaydın gelişini gösterin.
4. **Planımı Değerlendir** ile koruma gerekçesini veya yeni sürüm/farklar/önceki sürüm bağlantısını gösterin. Anahtar yoksa yeterli geçmişte Groq hatası beklenir; bu başarı sayılmaz. Anahtarsız revizyon kanıtı için aşağıdaki açıkça sahte istemcili test demosu kullanılır.
5. Gerçek model gösterilecekse anahtarı önceden yalnız backend'de ayarlayın ve tek kontrollü AI planı üretin. Yeni token değişikliklerinin sınıf öncesi doğrulanması gerekir.

### Kanıtların kapsamı

| Kayıt | Doğrulanan | Sınırı |
| --- | --- | --- |
| [6 Aralık demo raporu](docs/DEMO_DOGRULAMA_RAPORU.md), [API demo kanıtı](docs/demo_evidence.json) | Önceki kodda 195 backend/58 Node testi, lint/TypeScript; macOS Chrome mobil görünümü, gerçek FastAPI/geçici SQLite ile kural tabanlı akış ve yeniden açılış | Güncel token değişiklikleri için sonuç değildir; fiziksel telefon testi değildir. |
| Aynı rapordaki `--revision-test` | Sahte Groq istemcisiyle gerçek Python araçları, yeni sürüm, farklar ve eski kayıtlara erişim | Canlı Groq revizyonu değildir. |
| [11 Aralık araç raporu](docs/GROQ_ARAC_DOGRULAMA.md), [canlı plan kanıtı](docs/groq_draft_flow_evidence.json) | Önceki draft_id sürümünde tek gerçek Groq akışı: 4 model isteği/3 Python aracı, bağımsız son doğrulama, geçici SQLite kaydı ve GET; 225 backend testi/lint/TypeScript | Eski 8192 çıktı bütçesiyle yapılmıştır. Son aday/aşama/bütçe değişikliklerini doğrulamaz; mobil veya canlı revizyon kanıtı değildir. |
| [Limit raporu](docs/GROQ_LIMIT_DOGRULAMA.md), [limit kanıtı](docs/groq_limit_evidence.json) | Önceki 429 TPM 8000 tanısı; sonraki ayrı 400 `tool_use_failed` hataları | Yeni koşuların kotaya takılmayacağını kanıtlamaz. |
| [Prompt karşılaştırma rehberi](docs/PROMPT_KARSILASTIRMA.md), [eski durum kaydı](docs/prompt_comparison_status.json) | Aynı koşullarda karşılaştırma yöntemi ve eski `runs: []` kaydı | Temel/yapılandırılmış canlı karşılaştırma henüz yapılmadı. |
| Güncel kod | Aday kısaltma, aşama araçları ve küçük çıktı bütçeleri kodda mevcut | Testler, canlı Groq, bütçe yeterliliği ve token tasarrufu doğrulanmadı. Fiziksel iOS/Android ve native oturum kalıcılığı ayrıca doğrulanmalı. |

[Eski canlı durum dosyası](docs/live_groq_status.json), 6 Aralık'ta anahtar olmadığı için `not_verified` der; 11 Aralık'taki ayrı canlı plan kanıtını geçersiz kılmaz. JavaScript/Hermes export başarısı native derleme veya gerçek cihaz başarısı değildir.

### Agent AI kanıtı

`fitagent.agent` olayları araç isteğini (`agent_tool`), gerçek Python yürütmesini (`agent_tool_executed`), sonraki istekte iletilen sonuç sayısını (`agent_request ... forwarded_tool_results`) ve bağımsız doğrulamayı (`plan_final_validation` / `revision_final_validation`) ayırır. Güvenli kanıt dosyasında bu sıra gösterilir. Ham istek/yanıt, profil/not, token, anahtar veya modelin gizli muhakemesi gösterilmez.

### Prompt Engineering karşılaştırması

Temel prompt: `backend/prompts/workout_basic_v2.txt`. Yapılandırılmış prompt: `backend/prompts/workout_agent_v2.txt`. Revizyon prompt'u `workout_revision_v2.txt` ayrı akıştır. v1 dosyaları tarihsel olarak korunur; güncel draft_id protokolü için kullanılmaz.

`backend/scripts/compare_prompts.py`, `backend/fixtures/demo_profiles.json` içindeki aynı iki sentetik profili iki prompt ile çalıştırır. Model, temperature=0, aday sınırı, aşama çıktı bütçeleri, Python araçları ve doğrulama kuralları sabit tutulur; değişen sistem prompt'udur. Şemaya uygun sonuç, istenen/çalışan araçlar, modele dönen sonuçlar, ekipman/gün/süre uyumu, farklı taslak ve onarım sayıları raporlanır. Geçerli plan oluşmadıysa bilinmeyen kontrol başarılı sayılmaz. Tek koşu prompt üstünlüğünü kanıtlamaz; canlı karşılaştırma yapılmadan kazanan veya başarı yüzdesi verilemez.

### Test ve demo komutları (bu README görevinde çalıştırılmadı)

**Proje kökünde, ayrı kontrol terminali — kurulumdan sonra.** `requirements-test.txt`, runtime bağımlılıklarına pytest ekler; test kurulumuna ihtiyaç varsa ilk satırı çalıştırın:

```sh
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-test.txt
python -B -m pytest backend/tests -q -p no:cacheprovider
npm test
EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 npm run lint -- --no-cache
npm run typecheck -- --incremental false
```

Backend testleri geçici SQLite ve sahte model yanıtları kullanır; gerçek Groq çağırmaz. Node testleri TypeScript servislerini denetler; gerçek cihaz testi değildir. Yukarıdaki komutların bu güncel kodda geçeceği henüz doğrulanmadı.

**Proje kökünde, ayrı demo terminali — sanal ortam etkinleştirilmişken, API düzeyinde kural tabanlı örnek:**

```sh
python -m backend.scripts.lesson_demo --mode rule_based \
  --output /private/tmp/fitagent-lesson-evidence.json
```

Bu betik geçici SQLite/TestClient ile profil → plan → sonuç → değerlendirme → yeniden açılış akışını dener. Plan üretimi kural tabanlıdır; **değerlendirme yeterli geçmişte yine Groq kullanabilir**. Dolayısıyla backend'de anahtar varsa bu komut da revizyon kotası tüketebilir; tamamen anahtarsız kontrol için ayrı terminalde `GROQ_API_KEY= python -m backend.scripts.lesson_demo --mode rule_based --output /private/tmp/fitagent-lesson-evidence.json` kullanılır. Bu durumda değerlendirmede anahtar eksikliği ve eski planın korunması gösterilir.

**Proje kökünde, ayrı demo terminali — Chrome mobil görünümü testi (telefon testi değildir):**

```sh
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765 \
  npx expo export --platform web --output-dir /private/tmp/fitagent-lesson-web
node scripts/smoke-web.mjs /private/tmp/fitagent-lesson-web --lesson
# Ayrı, açıkça sahte Groq revizyon senaryosu:
node scripts/smoke-web.mjs /private/tmp/fitagent-lesson-web --revision-test
```

Bu betik kendi geçici servislerini başlatıp kapatır; 18765 portu boş olmalı, backend test bağımlılıkları kurulmuş olmalıdır. macOS Chrome varsayılan konumu kullanılır; başka konum için `CHROME_BIN` ayarlanır. Güncel kodla bu görevde çalıştırılmadı.

**Proje kökünde, ayrı demo terminali — yalnız bilinçli canlı Groq denemesi; gerçek kota kullanır:**

```sh
source backend/.venv/bin/activate
python -B -m backend.scripts.check_groq_draft_flow --live \
  --output /private/tmp/fitagent-draft-flow.json
# İsteğe bağlı kontrollü prompt karşılaştırması: iki profil × iki prompt, dört akış.
python -m backend.scripts.compare_prompts \
  --output /private/tmp/fitagent-prompt-comparison.json
```

İlk betik tek sentetik profil, geçici SQLite, en fazla altı model isteğiyle final doğrulama/kayıt/GET sonucunu ayrı raporlar. Karşılaştırma ise dört ayrı agent akışı yapar; arka arkaya çalıştırmak kota sınırına takılabilir. İkisi de bu README görevi sırasında çalıştırılmadı. Geçerli sonuç üretilemezse başarı veya kural tabanlı fallback uydurulmaz.

## Hızlı Başlat

İlk kez kullanıyorsanız önce [kurulumu](#5-macte-ilk-kurulum-ve-başlatma) tamamlayın. Daha önce kurulmuş projede:

**Terminal 1 — proje kökü:**

```sh
cd /projenin/bulundugu/fitagent-main
source backend/.venv/bin/activate
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

**Terminal 2 — proje kökü:**

```sh
cd /projenin/bulundugu/fitagent-main
curl --fail http://127.0.0.1:8000/health
EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_BASE_URL=http://localhost:8000 npm start
```

`/health` başarılıysa Expo terminalinde **w** → profilini kaydet → **Kural tabanlı** veya **AI ile oluştur** → **Planımı Oluştur**. İki terminal açık kalsın. AI seçeneği yalnız backend'de tanımlanmış Groq anahtarı gerektirir; güncel küçük token bütçeleri henüz canlı doğrulanmadı.
