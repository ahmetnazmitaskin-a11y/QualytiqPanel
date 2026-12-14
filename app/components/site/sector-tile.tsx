import Image from "next/image";
import styles from "./home.module.css";

/*
 * Fotoğraflı sektör kartı (tek bileşen, 2026-12-05): ana sayfadaki “Her sektörün riski farklı” kartı. Tam yüzey fotoğraf,
 * alttan koyulaşan örtü, beyaz başlık ve en çok iki satırlık açıklama; üzerine gelince fotoğraf yavaşça yakınlaşır.
 * Ana sayfa sektörleri, Tüm işletmeler dizini ve “Benzer işletmeler” aynı kartı kullanır. Fotoğraf dekoratiftir (alt="").
 */
export function SectorTile({ href, image, title, text, blur, width = 600, height = 800, priority = false }: { href: string; image: string; title: string; text: string; blur?: string; width?: number; height?: number; priority?: boolean }) {
  return (
    <a className={styles.sector} href={href} style={blur ? { backgroundImage: `url(${blur})` } : undefined}>
      <Image className={styles.sectorPhoto} src={image} alt="" width={width} height={height} loading={priority ? "eager" : "lazy"} unoptimized />
      <span className={styles.sectorText}><strong>{title}</strong><small>{text}</small></span>
    </a>
  );
}
