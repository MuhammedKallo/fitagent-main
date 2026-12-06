# FitAgent yerel ders demosu — 6 Aralık 2026

Profil, katalog, Python plan üretimi, antrenman sonucu ve geçmiş, açık kullanıcı eylemiyle değerlendirme, sürüm bağı ve önceki plan erişimi uygulandı. İstenen örnek profil başlangıç/ev/dambıl+mat/pazartesi–çarşamba–cuma/45 dakikadır. Sentetik profil kaynağı `backend/fixtures/demo_profiles.json` içindedir.

**Canlı Groq bağlantısı ve canlı prompt karşılaştırması doğrulanmadı: backend ortamında anahtar bulunmadı. Anahtar istenmedi.** Aşağıdaki sahte istemci sonuçları gerçek model sonucu değildir.

## Son teslim turunda yenilenenler

README'nin telefon komutları, shell yönlendirme karakteri olarak yorumlanabilecek `<bilgisayar-IP>` yer tutucusu yerine `FITAGENT_LAN_IP` değişkenini kullanacak şekilde düzeltildi. SQLite açıklaması mevcut `plan_state` / `plan_versions` tablolarını kapsayacak şekilde güncellendi. `lesson_demo.py` kanıtlara UTC çalıştırma zamanı, kanıt türü ve ayrı canlı üretim/revizyon doğrulama alanları ekler. `compare_prompts.py` bütçeleri agent sabitlerinden alır; modelin istediği, Python'da çalışan ve modele geri iletilen araçları ayrı ölçer. Başarısız/oluşmamış sonuçlar açık `null` alanlarla gösterilir.

Bu turdaki dosyalar: `README.md`, `backend/scripts/lesson_demo.py`, `backend/scripts/compare_prompts.py`, `docs/PROMPT_KARSILASTIRMA.md`, bu rapor ve `docs/demo_evidence.json`, `docs/live_groq_status.json`, `docs/prompt_comparison_status.json`. Yeni bağımlılık kurulmadı; mevcut demo veritabanı yerine geçici SQLite kullanıldı. Mevcut çalışma ağacında commit edilmemiş dosyalar bulunuyor; başka makineye yalnız mevcut commit taşınırsa tüm uygulama kaynakları gitmez. Bu görevde commit veya push yapılmadı.

Bu son teslim turunda 195 backend testi, 58 Node testi, cache kapalı lint, TypeScript, yeni web export (`/private/tmp/fitagent-delivery-web`), gerçek Chrome `--lesson` ve ayrı `--revision-test` yeniden çalıştırılıp geçti. API kanıt dosyaları yeni çalıştırma zamanlarıyla yenilendi. Gerçek Groq ve prompt karşılaştırma komutları anahtar eksikliğini bildirerek `not_verified` döndü; canlı çalışma sayısı sıfırdır. Aşağıdaki iOS/Android export ve pip kontrolü önceki aşamanın başarılı kayıtlarıdır; bu tur tekrar çalıştırılmadı. Fiziksel telefon testi yapılmadı.

## Gerçekten çalıştırılan kontroller

| Kontrol | Sonuç / kapsam |
| --- | --- |
| `backend/.venv/bin/python -m pytest backend/tests -q` | **195 geçti**, 1 Starlette TestClient deprecation warning'i. Geçici SQLite, gerçek Python işlevleri; model yanıtları sahte. |
| `npm test` | **58 geçti**. Gerçek TS servisleri, kontrollü HTTP/depolama doubles. |
| `EXPO_NO_TELEMETRY=1 npm run lint` | Başarılı. |
| `npm run typecheck` | Başarılı. |
| `python -m pip check` | Bozuk bağımlılık yok; sandbox pip cache yazma uyarısı var. |
| `git diff --check` | Başarılı. |
| Web export | `/private/tmp/fitagent-final-web` başarılı. |
| iOS ve Android export | `/private/tmp/fitagent-final-native` JavaScript/Hermes paketleri başarılı. Native derleme/cihaz testi değil. |
| Chrome `--lesson` | Gerçek headless Chrome, 390×844 mobil görünüm, gerçek HTTP/FastAPI/geçici SQLite; aşağıdaki ders akışı geçti. |
| Chrome `--revision-test` | Açıkça test sunucusu + **sahte Groq**, gerçek araçlar/validator/API/SQLite; revizyon ve eski sürüm bağlantısı geçti. |
| `lesson_demo --mode rule_based` | API üzerinden ders akışı ve backend yeniden açılışında profil/plan/geçmiş geri yükleme geçti. |
| `lesson_demo --mode groq` | `not_verified`, anahtar eksik. Gerçek model isteği yapılmadı. |
| `compare_prompts` | `not_verified`, **0 canlı çalışma**; karşılaştırma sonucu üretilmedi. |
| `.env`, `backend/.env` ignore kontrolü | İkisi de Git tarafından ignore ediliyor. Gerçek anahtar hiçbir rapora/örneğe yazılmadı. |

## Ders akışının gözlenen sonuçları

`--lesson`, normal `backend.app.main:app` kullanır. Sentetik yetişkin profili arayüzde oluşturulup kaydedildi; kural tabanlı plan açıldı. Pazartesi tamamlandı/5 puan, çarşamba atlandı kaydedildi; sayaç 1/3 oldu. Çift kaydetme tek POST gönderdi. **Planımı Değerlendir** anahtar eksikliğini açıkça gösterdi, planı/geçmişi değiştirmedi, AI başarısı göstermedi. Chrome normal kapatılıp açılınca profil, dambıl+mat/45 dakika tercihleri, plan ve geçmiş geri geldi. Backend durdurulup yeniden başlatıldığında hata ve elle retry akışı geçti.

`--revision-test`, yalnız `backend/tests/demo_revision_app.py` üzerinden sahte Groq yanıtları kullanır. Aynı örnek profilde modelin istediği geçmiş, arama, planlama ve doğrulama araçları Python'da gerçekten çalıştı. Yeni plan bağımsız son doğrulamadan sonra kaydedildi; fark listesi set/süre değişikliklerinden üretildi. Yeni sürüm açıldı, önceki sürüme dönüldü ve eski iki kayıt görüldü. Yeniden açılışta etkin sürüm ve eski sürümün kayıtları erişilebilir kaldı. **Bu sonuç canlı Groq doğrulaması sayılmaz.** Normal ürün başlangıcı bu test bağımlılığını yüklemez.

Backend testleri ayrıca model `keep`, aynı taslakta yeni sürüm oluşturmama, sahte ID/geçersiz son plan, modelin geçmiş aracını atlayamaması, hassas alanların modele gönderilmemesi, ağrı bildirimi, değerlendirme sürerken yeni ağrı/geri bildirim gelmesi, profil değişimi, kota/timeout/sağlayıcı hatası ve oturum izolasyonunu kapsıyor. İki eşzamanlı revizyon isteği tek etkin çocuk plan üretir; tekrar istek aynı çocuğu model çağırmadan döndürür. Eski plan ve eski antrenman kayıtları korunur.

## Agent kanıtını yeniden üretme

- [demo_evidence.json](demo_evidence.json): gerçekten çalıştırılmış **kural tabanlı** akışın güvenli olay kaydı.
- [live_groq_status.json](live_groq_status.json): gerçek Groq için açık `not_verified` durumu.
- [prompt_comparison_status.json](prompt_comparison_status.json): karşılaştırmanın çalıştırılmadığına ilişkin makine kaydı.

Gerçek anahtar backend'de tanımlandığında `python -m backend.scripts.lesson_demo --mode groq` çalıştırılır. Güvenli `events` sırası araç isteğini (`agent_tool name`), Python yürütmesini (`agent_tool_executed`), bir sonraki model isteğine iletilen araç sonucu sayısını (`agent_request ... forwarded_tool_results`), doğrulama denemesini ve `plan_final_validation` / `revision_final_validation` olayını gösterir. Anahtar, bearer token, profil/not gövdesi ve gizli model muhakemesi kaydedilmez. API hatası başarı olarak sayılmaz.

## Değişen dosyalar

- Backend: `backend/app/models.py`, `database.py`, `plan_versions.py`, `plan_routes.py`, `revisions.py`, `workouts.py`, `workout_agent.py`.
- Prompt ve örnekler: `backend/prompts/workout_basic_v1.txt`, `workout_revision_v1.txt`, `backend/fixtures/demo_profiles.json`. Yapılandırılmış temel referans `workout_agent_v1.txt` korundu.
- Mobil: `src/services/plan-service.ts`, `src/types/plan-revision.ts`, `src/components/fitagent/plan-revision.tsx`, `src/app/plan.tsx`, `src/i18n/translations.ts`.
- Test ve demo: `backend/tests/test_revisions.py`, `test_exercises.py`, `demo_revision_app.py`, `tests/revision.test.mjs`, `scripts/smoke-web.mjs`, `backend/scripts/lesson_demo.py`, `compare_prompts.py`.
- Belgeler: `README.md`, bu rapor, `docs/PROMPT_KARSILASTIRMA.md` ve üç JSON durum/kanıt dosyası.

## Demo öncesi kalan işler

Gerçek Groq anahtarı backend ortamında tanımlandıktan sonra canlı araç akışı ve iki prompt'un dört canlı koşusu çalıştırılmalı. Kota/erişim/model izinleri bu ortamda doğrulanmadı. Gerçek iOS/Android telefonu, Expo Go uyumu, LAN erişimi ve native SecureStore kalıcılığı cihazda denenmeli. macOS/Chrome ve JavaScript paketleme sonuçları fiziksel cihaz sonucu değildir. Temiz başka bir makinede sıfırdan kurulum yapılmadı; mevcut çalışma ortamında bağımlılıklar, testler ve paketleme kontrol edildi.

SQLite için tam migration framework'ü bulunmuyor. Ek tablolar idempotent hazırlanır, eski kayıtlar korunur; eski plan snapshot'ı yalnız mevcut profil ile uyum doğrulandıktan sonra dondurulur. Gerçek sınıf verisinden önce SQLite dosyasını koruyun. Proje yayımlanmadı, commit/push veya EAS build/submit/update yapılmadı.
