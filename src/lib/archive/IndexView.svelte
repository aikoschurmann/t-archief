<script lang="ts">
  import type { WorkItem } from '../utils/workLoader';
  import { pad } from './media';
  import Frame from './Frame.svelte';
  import { navigate } from './router.svelte';
  import { COPY, FREE_WORK } from '../site';

  let { works, colours = {} }: { works: WorkItem[]; colours?: Record<string, string> } = $props();

  // Desktop: the cover of the hovered project, the first one until you hover
  let hovered: WorkItem | undefined = $state();
  let preview = $derived(hovered ?? works[0]);

  // Stage and event work first; landscape and portrait under their own heading
  let groups = $derived([
    { label: '', items: works.filter(w => w.meta?.section !== FREE_WORK) },
    { label: COPY.nl.labels.free, items: works.filter(w => w.meta?.section === FREE_WORK) }
  ].filter(g => g.items.length));

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') navigate('/');
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="index grid">
  {#each groups as group (group.label)}
  {#if group.label}
    <h2 class="cell heading">{group.label}</h2>
  {/if}
  <ol class="list">
    {#each group.items as w, i (w.id)}
      <li>
        <a
          href={w.href}
          class="row"
          onmouseenter={() => (hovered = w)}
          onfocus={() => (hovered = w)}
        >
          <span class="name">
            <span class="dot" class:neutral={w.meta?.neutral} style:--colour={colours[w.id]}></span>
            <span class="cell title"><span class="num">{pad(i + 1)}</span>{w.title}</span>
          </span>
          <span class="cell cat">{w.meta?.category ?? ''}</span>
          <span class="cell year">{w.meta?.year ?? w.meta?.date ?? ''}</span>
          <span class="cell count">{#if w.videoUrl}▶&#xFE0E;&nbsp;{w.meta?.duration ?? "Video"}{:else}{pad(w.images.length)}<span class="count-label">&nbsp;beelden</span>{/if}</span>
        </a>
      </li>
    {/each}
  </ol>
  {/each}

  {#if preview?.url}
    <a href={preview.href} class="photo" aria-label={preview.title}>
      {#key preview.id}
        <Frame src={preview.home?.[0] ?? preview.url} alt={preview.title} sizes="33vw" />
      {/key}
    </a>
  {/if}
</div>

<style>
  .index {
    min-height: 100vh;
    padding-top: calc(var(--gap) * 2 + var(--bar) + 8vh);
    padding-bottom: calc(var(--gap) * 4 + var(--bar));
    align-items: start;
  }

  .heading {
    grid-column: 1 / 3;
    margin-top: calc(var(--gap) * 3);
    margin-bottom: 6px;
    background: var(--fg);
    color: var(--bg);
  }

  .list {
    grid-column: 1 / 9;
    list-style: none;
    display: grid;
    grid-template-columns: subgrid;
    row-gap: 6px;
  }
  li { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }

  .row {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: center;
    transition: opacity var(--speed) var(--ease);
  }
  @media (hover: hover) {
    .list:hover .row { opacity: 0.4; }
    .list:hover .row:hover { opacity: 1; }
  }

  .name {
    grid-column: 1 / 5;
    display: flex;
    gap: var(--gap);
    min-width: 0;
  }
  .dot {
    flex: none;
    width: var(--bar);
    height: var(--bar);
    border-radius: 50%;
    background: var(--colour, var(--dot));
    transition: border-radius var(--speed) var(--ease);
  }
  /* The index is a key to the colours, so every dot shows its own */
  .row:hover .dot, .row:focus-visible .dot { border-radius: 0; }
  .dot.neutral { filter: grayscale(1); }
  .title { flex: 1; min-width: 0; }
  .num { color: var(--mid); margin-right: 12px; font-variant-numeric: tabular-nums; }
  .cat { grid-column: 5 / 7; }
  .year { grid-column: 7 / 8; }
  .count { grid-column: 8 / 9; font-variant-numeric: tabular-nums; }

  .photo {
    grid-column: 9 / 13;
    grid-row: 1 / span 4;
    aspect-ratio: 4 / 5;
    position: sticky;
    top: calc(var(--gap) * 2 + var(--bar));
  }

  @media (max-width: 768px) {
    /* Rows stack from the top; without align-content the extra height of min-height: 100vh
       is shared between the rows and opens big gaps around the Vrij werk heading */
    .index { padding-top: calc(var(--gap) * 3 + var(--nav-h)); padding-bottom: calc(var(--gap) * 3 + env(safe-area-inset-bottom, 0px)); align-content: start; }
    .list { grid-column: 1 / 7; }
    .heading { grid-column: 1 / 4; }
    .name { grid-column: 1 / 6; }
    .count { grid-column: 6 / 7; justify-content: center; }
    .cat, .year, .photo, .count-label { display: none; }
  }
</style>
