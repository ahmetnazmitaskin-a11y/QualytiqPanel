/*
 * İşletme türü ikonları (lib/site/businesses.ts › icon anahtarı → Phosphor çizimi). Veri dosyası React içermesin diye
 * eşleme burada durur. Bilinmeyen anahtar Storefront'a düşer.
 */
import { createElement } from "react";
import type { Icon, IconProps } from "@phosphor-icons/react";
import {
  AirplaneTilt, Armchair, Baby, Barbell, BeerStein, Bed, Bread, Briefcase, Broom, Car, CarProfile, Coffee, Confetti, CookingPot,
  Desk, DeviceMobile, Drop, Eyeglasses, FilmSlate, Flower, FlowerLotus, ForkKnife, GameController, GraduationCap, HairDryer,
  Hamburger, HandPalm, Heartbeat, House, HouseLine, Island, Key, Moped, Package, PawPrint, PenNib, PersonSimpleTaiChi, Pill,
  Scales, Scissors, ShoppingBag, ShoppingCart, Sparkle, Stethoscope, Storefront, Syringe, Tent, Tooth, TreeStructure, Truck,
  TShirt, WashingMachine, Wrench,
} from "@phosphor-icons/react/dist/ssr";

const ICONS: Record<string, Icon> = {
  AirplaneTilt, Armchair, Baby, Barbell, BeerStein, Bed, Bread, Briefcase, Broom, Car, CarProfile, Coffee, Confetti, CookingPot,
  Desk, DeviceMobile, Drop, Eyeglasses, FilmSlate, Flower, FlowerLotus, ForkKnife, GameController, GraduationCap, HairDryer,
  Hamburger, HandPalm, Heartbeat, House, HouseLine, Island, Key, Moped, Package, PawPrint, PenNib, PersonSimpleTaiChi, Pill,
  Scales, Scissors, ShoppingBag, ShoppingCart, Sparkle, Stethoscope, Syringe, Tent, Tooth, TreeStructure, Truck, TShirt,
  WashingMachine, Wrench,
};

/** İşletme ikonu (tek bileşen): `name` veri dosyasındaki anahtar. */
export function BusinessIcon({ name, ...props }: { name: string } & IconProps) {
  return createElement(ICONS[name] ?? Storefront, props);
}
