<script lang="ts">
  import { untrack } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import type { WorkItem } from '../utils/workLoader';
  import { aspectRatio, displaySrc } from './media';
  import Frame from './Frame.svelte';
  import Strip from './Strip.svelte';
  import { wheelStepper } from './gestures';

  let {
    works,
    current = $bindable(0),
    work = $bindable(),
    colours = {}
  }: { works: WorkItem[]; current?: number; work?: WorkItem; colours?: Record<string, string> } = $props();

  // Index of the visible project. It starts at `current`, so coming back from a project lands
  // on that project.
  let step = $state(untrack(() => current));
  let viewH = $state(800);
  let viewW = $state(1200);
  // Phones: a vertical photo strip and a short dot column (measured from the reference site)
  let mobile = $derived(viewW <= 768);
  const firstRow = 12;
  let row = $derived(mobile ? 32 : 44);
  let roll = $derived(mobile ? 6 : 15);
  let ratios: Record<string, number> = $state({});
  let blockW = $state(0);
  let blockH = $state(0);

  $effect(() => {
    for (const w of works) {
      if (!w.url) continue;
      for (const img of w.images) aspectRatio(img).then(r => (ratios[img] = r));
    }
  });

  // Projects follow the order set in the editor (#/edit), stored as `order` in meta.json
  let ordered = $derived(works);

  $effect(() => {
    if (!ordered.length) return;
    current = Math.min(step, ordered.length - 1);
    work = ordered[current];
  });

  // The block height never changes. Photos keep their own shape at that height and as many
  // as fit are shown (max 3). When photos are too wide together, every tile gets equally
  // narrower and crops a little at the sides instead of the whole block shrinking.
  const GAP = 12;
  let layout = $derived.by(() => {
    const w = work;
    if (!w || !blockW) return [] as { src: string; width: number; height: number }[];
    const ratio = (src: string) => ratios[src] ?? 1.5;
    const all = [w.url, ...w.images.filter(i => i !== w.url)];

    let frames: string[];
    if (w.home?.length) {
      // Photos picked in the editor are always shown
      frames = w.home.slice(0, 3);
    } else {
      frames = [];
      let used = 0;
      for (const src of all) {
        const width = blockH * ratio(src) + (frames.length ? GAP : 0);
        if (frames.length && used + width > blockW) break;
        frames.push(src);
        used += width;
        if (frames.length === 3) break;
      }
      // Rather two slightly cropped photos than one on its own
      if (frames.length === 1 && all.length > 1) frames = all.slice(0, 2);
    }
    if (frames.some(src => ratios[src] === undefined)) return [];

    const natural = frames.map(src => blockH * ratio(src));
    const room = blockW - GAP * (frames.length - 1);
    const total = natural.reduce((a, b) => a + b, 0);
    const shrink = Math.min(1, room / total);
    // Next to a film nothing is cropped: both get smaller together
    const height = w.videoUrl ? blockH * shrink : blockH;
    return frames.map((src, i) => ({ src, width: natural[i] * shrink, height }));
  });

  // A project with a film plays it here, silently and on repeat, where its still would be.
  // Visitors who ask for less motion get the still.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const plays = (w: WorkItem, src: string) => !still && !!w.videoUrl && src === w.images[0];
  // It starts silent every time the project comes into view; the button turns the sound on
  let film: HTMLVideoElement | undefined = $state();
  let sound = $state(false);
  function startSilent(node: HTMLVideoElement) {
    film = node;
    sound = false;
    node.muted = true; // set from code: the attribute alone doesn't always count for autoplay
    node.play().catch(() => {});
    return {
      destroy() {
        if (film === node) film = undefined;
      }
    };
  }
  function toggleSound() {
    if (!film) return;
    sound = !sound;
    film.muted = !sound;
    if (film.paused) film.play().catch(() => {});
  }
  // Phones keep the neighbouring slides ready, so there the film only runs while it's the one shown
  $effect(() => {
    if (!mobile || !film) return;
    if (work?.videoUrl) film.play().catch(() => {});
    else {
      film.pause();
      film.muted = true;
      sound = false;
    }
  });

  let upcoming = $derived(
    still || mobile || work?.videoUrl ? undefined : (ordered[current + 1]?.videoUrl ?? ordered[current - 1]?.videoUrl)
  );

  // Where the film sits in the block, for the button on top of it
  let filmLeft = $derived((blockW - layout.reduce((sum, t) => sum + t.width, 0) - GAP * (layout.length - 1)) / 2);
  let filmBottom = $derived((blockH - (layout[0]?.height ?? 0)) / 2);

  // One dot per project. The current one becomes the square in the top-left corner; the ones
  // before it slide up out of view.
  let rows = $derived(ordered.map((w, key) => ({ key, w })));

  // Title text rolls: the old line rises out, the new one rises in from below
  function rollIn(_node: Element) {
    const d = roll;
    return { duration: 400, easing: cubicInOut, css: (t: number) => `opacity: ${t}; transform: translateY(${(1 - t) * d}px);` };
  }
  function rollOut(_node: Element) {
    const d = roll;
    return { duration: 400, easing: cubicInOut, css: (t: number) => `opacity: ${t}; transform: translateY(${-(1 - t) * d}px);` };
  }

  function go(delta: number) {
    step = Math.max(0, Math.min(ordered.length - 1, step + delta));
  }

  // Desktop: one wheel/trackpad swipe = one project (phones: the strip handles input itself)
  const onWheel = wheelStepper(direction => {
    if (!mobile) go(direction);
  });

  // Tablets: a swipe in either direction moves one project
  let touchStart: { x: number; y: number } | null = null;

  function onTouchStart(e: TouchEvent) {
    if (mobile) return;
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function onTouchEnd(e: TouchEvent) {
    if (!touchStart) return;
    const dx = touchStart.x - e.changedTouches[0].clientX;
    const dy = touchStart.y - e.changedTouches[0].clientY;
    touchStart = null;
    const delta = Math.abs(dy) > Math.abs(dx) ? dy : dx;
    if (Math.abs(delta) > 40) go(delta > 0 ? 1 : -1);
  }

  function onKey(e: KeyboardEvent) {
    if (mobile) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(-1);
  }
</script>

<svelte:window
  onwheel={onWheel}
  onkeydown={onKey}
  ontouchstart={onTouchStart}
  ontouchend={onTouchEnd}
  bind:innerHeight={viewH}
  bind:innerWidth={viewW}
/>

<div class="dots" aria-label="Projecten">
  {#each rows as { key, w } (key)}
    <button
      class="row"
      class:active={key === step}
      class:faded={mobile && key - step > 2}
      style:transform="translateY({(key - step) * row + firstRow}px)"
      onclick={() => (step = key)}
      aria-label={w.title}
      tabindex={key === step ? -1 : 0}
    >
      <span class="dot" class:neutral={w.meta?.neutral} style:--colour={colours[w.id]}></span>
      <span class="label">{w.title}</span>
    </button>
  {/each}
</div>

{#if work}
  <div class="title-bar grid">
    <a href={work.href} class="title cell">
      {#key work.id}
        <span class="line" in:rollIn out:rollOut>{work.title}<span class="go">&nbsp;→</span></span>
      {/key}
    </a>
    <span class="cell counter">{String(current + 1).padStart(2, '0')} / {String(ordered.length).padStart(2, '0')}</span>
  </div>
{/if}

{#snippet phoneFilm(i: number)}
  <span class="phone-film">
    <video use:startSilent src={ordered[i].phoneVideoUrl ?? ordered[i].videoUrl} poster={ordered[i].firstFrame ?? displaySrc(ordered[i].images[0])} preload="auto" loop playsinline muted aria-label={ordered[i].title}></video>
    <button class="cell" onclick={e => { e.preventDefault(); e.stopPropagation(); toggleSound(); }}>{sound ? 'Geluid uit' : 'Geluid aan'}</button>
  </span>
{/snippet}

{#if mobile}
  <Strip
    bind:step
    count={ordered.length}
    itemAt={i => {
      const w = ordered[i];
      const src = w.home?.[0] ?? w.url;
      return { src, alt: w.title, href: w.href, ratio: ratios[src], content: plays(w, src) ? phoneFilm : undefined };
    }}
    {viewH}
  />
{:else}
{#if upcoming}
  <!-- Loads the start of a film one project ahead, so it plays the moment you get there -->
  {#key upcoming}<video class="ahead" src={upcoming} preload="auto" muted aria-hidden="true" tabindex="-1"></video>{/key}
{/if}
<div class="stage grid">
  {#if work}
    <a href={work.href} class="block" bind:clientWidth={blockW} bind:clientHeight={blockH}>
      {#each layout as { src, width, height } (src)}
        <span class="tile" style:width="{width}px" style:height="{height}px">
          {#if plays(work, src)}
            <video use:startSilent src={work.videoUrl} poster={work.firstFrame ?? displaySrc(src)} preload="auto" loop playsinline muted aria-label={work.title}></video>
          {:else}
            <Frame {src} alt={work.title} sizes="50vw" />
          {/if}
        </span>
      {/each}
    </a>
    {#if film}
      <!-- Beside the link, not in it, so it doesn't open the project -->
      <div class="over">
        <button class="cell" style:left="{filmLeft + GAP}px" style:bottom="{filmBottom + GAP}px" onclick={toggleSound}>
          {sound ? 'Geluid uit' : 'Geluid aan'}
        </button>
      </div>
    {/if}
  {/if}
</div>
{/if}

<style>
  .dot.neutral { filter: grayscale(1); }
  .dots {
    position: fixed;
    top: var(--nav-h);
    left: 0;
    bottom: 0;
    width: 40vw;
    overflow: hidden;
    z-index: 40;
    pointer-events: none;
  }

  .row {
    position: absolute;
    top: 0;
    left: var(--gap);
    display: flex;
    align-items: center;
    padding: 0;
    cursor: pointer;
    pointer-events: auto;
    transition: transform 700ms cubic-bezier(0.33, 1, 0.68, 1), opacity var(--speed) var(--ease), filter var(--speed) var(--ease);
  }
  .row.faded { opacity: 0; filter: blur(1px); pointer-events: none; }

  /* Grey dots; the current project, and the one you point at, show their colour */
  .dot {
    width: var(--bar);
    height: var(--bar);
    border-radius: 50%;
    background: var(--dot);
    transition: border-radius var(--speed) var(--ease), background var(--speed) var(--ease);
  }
  .row:hover .dot, .row.active .dot { border-radius: 0; background: var(--colour, var(--fg)); }

  /* Pointing at any dot shows every project's name, as cells lined up with the title above;
     the one you point at turns black. They hide after a short pause, so moving from dot to dot
     doesn't flicker. */
  .label {
    position: absolute;
    left: calc(100% + var(--gap));
    display: flex;
    align-items: center;
    height: var(--bar);
    padding: 0 6px;
    background: var(--cell);
    font-size: var(--label);
    font-weight: 700;
    white-space: nowrap;
    opacity: 0;
    transform: translateX(-4px);
    pointer-events: none;
    transition: opacity var(--speed) var(--ease) 250ms, transform var(--speed) var(--ease) 250ms;
  }
  .dots:has(.row:hover, .row:focus-visible) .label {
    opacity: 1;
    transform: none;
    pointer-events: auto;
    transition-delay: 0ms;
  }
  .row:hover .label, .row:focus-visible .label { background: var(--fg); color: var(--bg); }
  /* The current project's name is in the title cell already */
  .row.active .label { display: none; }

  .title-bar {
    position: fixed;
    top: calc(var(--gap) + var(--nav-h));
    left: 0;
    right: 0;
    z-index: 50;
    pointer-events: none;
  }

  .title {
    grid-column: 1 / 5;
    grid-row: 1;
    margin-left: calc(var(--bar) + var(--gap));
    position: relative;
    pointer-events: auto;
  }

  /* The counter lives in the top bar on desktop */
  .counter { display: none; }

  .line {
    position: absolute;
    left: 6px;
    right: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stage {
    height: 100vh;
    align-items: center;
  }

  .ahead { display: none; }
  .phone-film { position: relative; display: block; height: 100%; }
  .phone-film video { display: block; width: 100%; height: 100%; object-fit: cover; }
  .phone-film button { position: absolute; left: var(--gap); bottom: var(--gap); cursor: pointer; }

  .over {
    grid-column: 2 / 12;
    grid-row: 1;
    position: relative;
    height: 64vh;
    pointer-events: none;
  }
  .over button { position: absolute; cursor: pointer; pointer-events: auto; }

  .block {
    grid-column: 2 / 12;
    grid-row: 1;
    height: 64vh;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--gap);
  }

  .tile {
    height: 100%;
    max-width: 100%;
    flex: none;
  }
  .tile video { display: block; width: 100%; height: 100%; object-fit: cover; }

  @media (max-width: 768px) {
    .label { display: none; }
    .title { grid-column: 1 / 6; }
    .counter { display: flex; grid-column: 6 / 7; grid-row: 1; justify-content: center; font-variant-numeric: tabular-nums; }
  }
</style>
