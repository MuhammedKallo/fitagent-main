# Groq üçüncü istek ve draft_id doğrulaması — 11 Aralık 2026

**Sonraki token azaltma değişikliği:** Bu rapordaki canlı başarı ve 225 test, adayların kısaltılması/aşamaya özel araçlar/küçük çıktı bütçeleri eklenmeden önceki kod içindir. Yeni değişiklikte kullanıcı isteğiyle test, lint, TypeScript ve canlı Groq çalıştırılmadı. Yeni ayarlar ve gönderilmeyen alanlar [README](../README.md) başındadır. Buradaki 8192 bütçesi ve bütün araç şemalarının her istekte gönderilmesi önceki doğrulanan koşuyu anlatır; yeni kodun başarısı veya token tasarrufu ölçülmedi.


## İki farklı hata

Önceki canlı HTTP 429, sağlayıcının açık TPM ifadesi ve sayısal başlığıyla **8000 token/dakika** olarak doğrulanmıştı; Retry-After 1 saniyeydi. Sonraki `400 tool_use_failed` aynı tanı değildir. Önceki hatanın `failed_generation` içeriği saklanmadığından kesin argüman hatası geriye dönük belirlenemiyor. Yeni başarılı koşu, TPM kotasının kaldırıldığını veya bütün sonraki çağrıların geçeceğini kanıtlamaz. Önceki ölçümler [limit raporunda](GROQ_LIMIT_DOGRULAMA.md) korunur.

## Protokol incelemesi ve değişiklik

`workout_agent.py` önce assistant.tool_calls mesajını, ardından her çağrının ID'siyle role=tool sonucunu ekliyordu; sıralama hatası bulunmadı. Yeni sahte istemci testleri ilk üç istekte sırasıyla 2/4/6 mesajı, tüm sonuçların eşleşmesini ve çoklu araç çağrılarının sıralı yanıtlarını doğruluyor.

Groq'un [yerel araç çağırma belgesindeki](https://console.groq.com/docs/tool-use/local-tool-calling) eşleştirme korunur. İsteklerde aynı üç araç şeması vardır; [API referansına](https://console.groq.com/docs/api-reference) uygun `tool_choice: auto` kullanılır. `response_format` gönderilmez; zorunlu JSON modu ve araç modu çatışması bulunmadı. Sağlayıcı araç doğrulaması kapatılmadı. Önceki prompt üçüncü adımda tam haftalık taslağı validate_workout_plan argümanına, ardından final yanıta tekrar yazdırıyordu; doğrulama şeması da bütün iç içe plan modelini taşıyordu. Bu karmaşıklık giderildi; önceki 400'ün kesin nedeni olarak sunulmuyor.

- `create_workout_schedule` mevcut Python planlayıcısını çağırır. Tam taslağı yalnız `generate_agent_plan` çağrısının yerel sözlüğünde tutar; modele `draft_id`, günler, seçilen egzersiz ID'leri ve süre özeti döner.
- `validate_workout_plan` araç şeması yalnız `draft_id` kabul eder. Bilinmeyen veya başka çalışmadan gelen ID 422 `agent_invalid_draft_id` ile reddedilir; model araç parametrelerine tam plan ekleyemez.
- Final model JSON'u `{"draft_id":"..."}` biçimindedir. Seçilen taslağın gerçek doğrulama aracından geçmiş olması gerekir. Sunucu tam taslağı yeniden şema/Python doğrulamasından geçirir; endpoint kayıttan hemen önce bir kez daha doğrular. Mobil/API tam plan yanıtı değişmedi.
- Revizyon da aynı referans protokolünü kullanır; model aday alt kümesi seçip gerçek planlayıcıdan yeni taslak alabilir, reçeteleri serbestçe yeniden yazamaz. keep/revise kararı ve mevcut sunucu korumaları korunur. Revizyon regresyonları sahte istemciyle geçti; bu görevde canlı revizyon çağrısı yapılmadı.
- `workout_agent_v2.txt`, `workout_revision_v2.txt`, `workout_basic_v2.txt` yeni sözleşmeyi açıklar. v1 dosyaları tarihsel olarak kalır. Karşılaştırma betiği iki v2 prompt'u aynı sözleşmeyle kullanır; canlı prompt karşılaştırması yapılmadı.

`groq_client.py:failed_generation_diagnosis`, hata gövdesini mevcut 16 KiB sınırı içinde yalnız bellekte inceler. Tek, tanınabilir JSON/function-tag çağrısından yalnız izinli araç adı ve sabit kategori üretir: missing_required_argument, unexpected_argument, invalid_json_arguments, invalid_argument_shape, unknown_tool, unavailable_tool veya unknown. Belirsiz biçim/muhakeme bilinmeyen kalır. Argümanlar, ham gövde, profil, anahtar ve muhakeme loglanmaz; başarısız üretim çalıştırılmaz veya onarılıp yeniden gönderilmez. Tanı testleri bu sızıntıları kontrol eder. Yeni canlı koşuda hata olmadığı için bu kategoriler canlı hata üzerinde doğrulanmadı.

Model **openai/gpt-oss-20b**, temperature **0**, max_completion_tokens **8192** korundu. HTTP retry, bekleyip yeniden deneme veya sessiz kural tabanlı fallback eklenmedi.

## Tek canlı API denemesi

[Makine kanıtı](groq_draft_flow_evidence.json): UTC zaman damgası raporun içindedir. Aynı `home_dumbbell_mat_45` sentetik yetişkin profili: başlangıç, ev, dambıl+mat, pazartesi/çarşamba/cuma, 45 dakika. Bir agent akışı; üst sınır altı model isteği, gerçek kullanım dört istek, üç araç, bir farklı taslak, onarım yok.

| Kontrol | Sonuç |
| --- | --- |
| 1. model isteği → search_exercises | Gerçek Python araması çalıştı |
| 2. model isteği → create_workout_schedule | Gerçek Python planlayıcısı çalıştı |
| 3. istek, önceki iki araç sonucu ile | Başarılı; validate_workout_plan istedi ve gerçek doğrulama geçti |
| 4. istek, üç araç sonucu ile | Başarılı final draft_id; agent tam taslağı yeniden doğruladı |
| Kayıt öncesi bağımsız endpoint doğrulaması | valid=True |
| POST /plans/generate | HTTP 201, geçici SQLite'ta bir plan |
| GET /plans/{id} | Kaydedilen tam planla eşleşti |

Üçüncü isteğin JSON mesajları 6668 bayt, araç şemaları 1440 bayttı. Bunlar json.dumps ile ölçülen mesaj/şema baytlarıdır; toplam HTTP gövdesi veya token sayıları değildir; önceki raporla kesin token tasarrufu karşılaştırması yapılmaz. Geçici veritabanı test sonunda kaldırıldı; mevcut uygulama veritabanı kullanılmadı. Yalnız güvenli sayısal ölçüler, sabit olaylar ve sonuç bayrakları saklandı.

Tekrar çalıştırmak **gerçek kota kullanır**; bu görevde yalnız aşağıdaki bir canlı çalıştırma yapıldı:

```sh
backend/.venv/bin/python -B -m backend.scripts.check_groq_draft_flow \
  --live --output /private/tmp/fitagent-draft-flow.json
```

## Regresyon ve platform

macOS yerel Python 3.13 / FastAPI TestClient / geçici SQLite üzerinde:

```sh
backend/.venv/bin/python -B -m pytest backend/tests -q -p no:cacheprovider
# 225 passed, 1 mevcut Starlette TestClient deprecation warning
EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 npm run lint -- --no-cache
# başarılı
npm run typecheck -- --incremental false
# başarılı
```

Kapsam: ilk üç mesaj/eşleşme ve araç şemaları, batch sırası, bilinmeyen/başka çalışma ID'si, sahte katalog ID'si, süre/ekipman/gün/hedef ihlali, bozuk reçete, en fazla üç taslak, bağımsız final ve kayıt öncesi kontrollerin reddi, geçersiz planın kaydedilmemesi, eski revizyon/sürüm/izolasyon testleri. Yedi günlük tam taslağın kayıpsız sunucuda tutulması ve API plan doğrulaması sahte istemciyle test edildi; canlı profil üç günlüktür.

Bu görevde fiziksel iOS/Android, mobil ekran akışı ve canlı revizyon test edilmedi. Anahtar/ayarlar değiştirilmedi; yayınlama, commit veya push yapılmadı.

## Değişen dosyalar

- Agent ve güvenli tanı: `backend/app/workout_agent.py`, `backend/app/groq_client.py`.
- Yeni promptlar: `backend/prompts/workout_agent_v2.txt`, `backend/prompts/workout_revision_v2.txt`, `backend/prompts/workout_basic_v2.txt`.
- Betikler: `backend/scripts/check_groq_draft_flow.py` (yeni), `backend/scripts/compare_prompts.py`.
- Testler: `backend/tests/test_draft_protocol.py` (yeni), `backend/tests/test_agent.py`, `backend/tests/test_groq_limits.py`, `backend/tests/test_revisions.py`.
- Belgeler: `README.md`, `docs/GROQ_LIMIT_DOGRULAMA.md`, `docs/PROMPT_KARSILASTIRMA.md`, bu rapor ve `docs/groq_draft_flow_evidence.json` (yeni).
