import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cssPath = fileURLToPath(new URL("../app/globals.css", import.meta.url));
let css = readFileSync(cssPath, "utf8");

const sizeToken = (raw) => {
  const important = /\s*!important\s*$/.test(raw);
  const clean = raw.replace(/\s*!important\s*$/, "").trim();
  if (clean === "0") return `0${important ? " !important" : ""}`;
  const px = [...clean.matchAll(/([\d.]+)px/g)].map((match) => Number(match[1]));
  if (!px.length) return raw;
  const max = Math.max(...px);
  const token = max >= 70 ? "--type-display-xl"
    : max >= 56 ? "--type-display"
      : max >= 44 ? "--type-h1"
        : max >= 36 ? "--type-h2"
          : max >= 28 ? "--type-h3"
            : max >= 22 ? "--type-h4"
              : max >= 18 ? "--type-body-lg"
                : max >= 16 ? "--type-body"
                  : max >= 14 ? "--type-small"
                    : max >= 13 ? "--type-label"
                      : "--type-caption";
  return `var(${token})${important ? " !important" : ""}`;
};

const weightToken = (raw) => {
  const important = /\s*!important\s*$/.test(raw);
  const clean = raw.replace(/\s*!important\s*$/, "").trim();
  const numeric = Number(clean);
  if (!Number.isFinite(numeric)) return raw;
  const token = numeric >= 700 ? "--weight-bold"
    : numeric >= 575 ? "--weight-semibold"
      : numeric >= 475 ? "--weight-medium"
        : "--weight-regular";
  return `var(${token})${important ? " !important" : ""}`;
};

const leadingToken = (raw) => {
  const important = /\s*!important\s*$/.test(raw);
  const clean = raw.replace(/\s*!important\s*$/, "").trim();
  const numeric = Number(clean);
  let token;
  if (/px$/.test(clean)) token = "--leading-control";
  else if (!Number.isFinite(numeric)) return raw;
  else if (numeric <= 1) token = "--leading-none";
  else if (numeric <= 1.1) token = "--leading-display";
  else if (numeric <= 1.25) token = "--leading-heading";
  else if (numeric <= 1.4) token = "--leading-title";
  else if (numeric <= 1.5) token = "--leading-caption";
  else if (numeric <= 1.62) token = "--leading-body";
  else token = "--leading-prose";
  return `var(${token})${important ? " !important" : ""}`;
};

const trackingToken = (raw) => {
  const important = /\s*!important\s*$/.test(raw);
  const clean = raw.replace(/\s*!important\s*$/, "").trim();
  const numeric = Number(clean.replace("em", ""));
  if (!Number.isFinite(numeric)) return raw;
  const token = numeric <= -0.03 ? "--tracking-display"
    : numeric < 0 ? "--tracking-heading"
      : numeric > 0 ? "--tracking-label"
        : "--tracking-normal";
  return `var(${token})${important ? " !important" : ""}`;
};

css = css
  .replace(/font-size:\s*([^;}\r\n]+)/g, (_, value) => `font-size: ${sizeToken(value)}`)
  .replace(/font-weight:\s*([^;}\r\n]+)/g, (_, value) => `font-weight: ${weightToken(value)}`)
  .replace(/line-height:\s*([^;}\r\n]+)/g, (_, value) => `line-height: ${leadingToken(value)}`)
  .replace(/letter-spacing:\s*([^;}\r\n]+)/g, (_, value) => `letter-spacing: ${trackingToken(value)}`);

writeFileSync(cssPath, css);
