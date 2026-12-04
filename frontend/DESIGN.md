---
version: alpha
name: Sentinels of Truth
description: A fact-verification tool for people who forward news; calm, forensic, trustworthy.
colors:
  background: "#fbfaf8"
  foreground: "#16181d"
  primary: "#0369a1"
  primary-foreground: "#ffffff"
  muted: "#f3f1ec"
  muted-foreground: "#5b616e"
  border: "#e7e4dd"
typography:
  display:
    fontFamily: Newsreader Variable
    fontSize: 60px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: -0.02em
  body:
    fontFamily: Inter Variable
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: 8px
  md: 12px
  lg: 16px
spacing:
  section: 96px
  gutter: 24px
motion:
  enter:
    duration: 300ms
    timingFunction: ease-out
---

## Overview

Sentinels of Truth is a fact-checking desk for ordinary readers: paste a claim, headline, or WhatsApp forward and get a verdict with sources. The mood is forensic, calm, and trustworthy. The reference is a serious newspaper's evidence page, not a hype-driven AI product. The anti-reference is a neon chatbot with a purple gradient.

The public landing page pairs one dark, focused "evidence desk" hero with warm paper sections below. The dark hero is the one place where a controlled light effect is allowed; the reading sections stay quiet and paper-like.

## Colors

One accent: deep evidence blue `#0369a1` in light mode, bright cyan `#7df9ff` in dark mode. It may appear on the primary action, focus rings, active tabs, links, and the animated input border. It may not appear as large filled backgrounds or as a second decorative palette.

The hero uses near-black with white type. The input card is always a dark surface inside the hero, even in light mode, so the cyan focus state remains legible.

## Typography

Newsreader for headlines and claim quotations; Inter for controls, labels, and body copy. Headlines are large and editorial, never uppercase. Small labels use 11–12px medium weight with wide tracking.

## Layout

One centered reading column, max 3xl for the claim form and 6xl for marketing sections. The hero is generous: headline, subtext, then the input card. Sections below are 96px apart. Cards are quiet outlines on paper, not floating glass.

## Motion

Motion is limited to three things: the hero's one-shot light sweep, the slow shine travelling around the claim input border, and short fades/slides when results arrive. Buttons keep their existing motion. Everything stops for `prefers-reduced-motion`.

## Do's and Don'ts

- Do keep the input card the visual focus of the hero.
- Do keep every button exactly as it is; change only the background and input treatment.
- Do keep evidence and source links at higher contrast than decoration.
- Don't add a second accent colour or a rainbow gradient.
- Don't let a background effect move continuously across the reading sections.

## Decisions

- 2026-12-04 · hero background: `spotlight` over a faint tokenised grid, replacing LightRays · a single beam of light on evidence matches the product and is calmer than animated rays.
- 2026-12-04 · claim input: `comp-73` inset-label textarea inside the existing `GlowCard`, wrapped by `shine-border` · gives the field a clear label and a slow cyan edge without touching the buttons.
