// Çekirdek dosyalar tarayıcı için yazıldı ve window.QPL nesnesine bağlanır; sunucuda window yoktur.
if (typeof globalThis.window === "undefined") globalThis.window = globalThis;
