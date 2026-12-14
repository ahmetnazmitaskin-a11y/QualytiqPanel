"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { BusinessCard, type BusinessCardData } from "./business-card";
import styles from "./business.module.css";

/*
 * Tüm işletmeler dizini: arama (ad + kısa açıklama, Türkçe büyük/küçük harf duyarsız) ve kategori süzgeci. "Tümü"
 * seçiliyken kartlar kategori başlıkları altında gruplanır; arama veya kategori seçilince tek ızgara olur.
 */

export type DirectoryGroup = { id: string; label: string; items: BusinessCardData[] };

const fold = (value: string) => value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");

/** Son sıra boş kalmasın: 3 sütunda artan 1 ya da 2 kart, ana sayfadaki sektör sırası gibi yatay olarak büyür (CSS). */
const gridRest = (count: number) => ({ "data-rest": count % 3 || undefined, "data-odd": count % 2 || undefined });

export function BusinessDirectory({ groups }: { groups: DirectoryGroup[] }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>("all");
  const deferred = useDeferredValue(query);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);

  const visible = useMemo(() => {
    const needle = fold(deferred.trim());
    return groups
      .filter((group) => active === "all" || group.id === active)
      .map((group) => ({ ...group, items: needle ? group.items.filter((item) => fold(`${item.name} ${item.short} ${group.label}`).includes(needle)) : group.items }))
      .filter((group) => group.items.length > 0);
  }, [groups, active, deferred]);

  const count = visible.reduce((sum, group) => sum + group.items.length, 0);
  const grouped = active === "all" && !deferred.trim();

  return (
    <div>
      <div className={styles.toolbar}>
        <SearchField containerClassName={styles.search} label="İşletme türü ara" placeholder="İşletme türü arayın: kuaför, otel, diş kliniği…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <ul className={styles.chips} aria-label="Kategoriye göre süz">
          <li><button type="button" aria-pressed={active === "all"} onClick={() => setActive("all")}>Tümü <span>{total}</span></button></li>
          {groups.map((group) => (
            <li key={group.id}><button type="button" aria-pressed={active === group.id} onClick={() => setActive(group.id)}>{group.label} <span>{group.items.length}</span></button></li>
          ))}
        </ul>
        <p className={styles.count} aria-live="polite">{count} işletme türü gösteriliyor</p>
      </div>

      {count === 0 ? (
        <div className={styles.empty}>
          <p>Aradığınız işletme türü listede yok. Qualytiq her işletmede aynı yanıt standardıyla çalışır; kurulumda size en yakın türü seçebilirsiniz.</p>
          <Button variant="outline" onClick={() => { setQuery(""); setActive("all"); }}>Aramayı temizle</Button>
        </div>
      ) : grouped ? (
        visible.map((group) => (
          <section key={group.id} className={styles.dirGroup} aria-labelledby={`dir-${group.id}`}>
            <h2 id={`dir-${group.id}`}>{group.label} <small>{group.items.length}</small></h2>
            <ul className={styles.dirGrid} {...gridRest(group.items.length)}>{group.items.map((item) => <li key={item.slug}><BusinessCard item={item} /></li>)}</ul>
          </section>
        ))
      ) : (
        <ul className={styles.dirGrid} {...gridRest(count)}>{visible.flatMap((group) => group.items.map((item) => <li key={item.slug}><BusinessCard item={item} /></li>))}</ul>
      )}
    </div>
  );
}
