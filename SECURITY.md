# Güvenlik

OAuth bilgilerini `.env` veya işletim sistemi ortamında tut. Yerel SQLite veritabanı yenileme tokenını içerir. Veritabanını, medya dosyalarını ve Google kimlik bilgilerini depoya ekleme veya hata bildirimine iliştirme.

Yerel onay komutunu yalnızca kanal operatörü çalıştırmalı. MCP ile aynı kullanıcı hesabında serbest kabuk erişimi olan bir ajan yerel onay veritabanına erişebilir. Böyle bir ajana bu hesabın kabuk erişimini verme.

Bir güvenlik açığı bulursan depo sahibine özel kanaldan bildir. Tekrarlama adımlarını, etkilenen sürümü ve etkiyi yaz. Gerçek token veya özel kanal verisi paylaşma. Bir OAuth sırrı veya token sızarsa Google hesabından erişimi iptal et ve ilgili kimlik bilgilerini yenile.
