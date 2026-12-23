<script lang="ts">
  import { untrack } from 'svelte';
  import { displaySrc } from './media';

  // A video in the site's own style instead of the browser's control bar. Click the picture to
  // play or pause; the labels and the progress line only show when paused or when the pointer
  // moves. It starts by itself, except for visitors who ask for less motion, and
  // returns to its still when it ends.
  let { src, poster, firstFrame, title, duration: length = '' }: { src: string; poster: string; firstFrame?: string; title: string; duration?: string } = $props();

  let box: HTMLDivElement;
  let video: HTMLVideoElement;
  let started = $state(false);
  let paused = $state(true);
  let muted = $state(false);
  let time = $state(0);
  let duration = $state(0);
  let awake = $state(false);
  let timer: ReturnType<typeof setTimeout>;

  // Browsers refuse sound before the visitor has clicked anything: then it starts muted and the
  // labels stay up, so the sound button is easy to find
  let silenced = $state(false);

  // While it's about to start by itself, the film's own first frame stands in, so the picture
  // doesn't jump when it does
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let starting = $state(!calm);

  let shown = $derived(paused || awake || (silenced && muted));

  function wake(ms = 1600) {
    awake = true;
    clearTimeout(timer);
    timer = setTimeout(() => (awake = false), ms);
  }

  function toggle() {
    if (video.paused) {
      started = true;
      awake = false;
      video.play().catch(() => (started = video.currentTime > 0));
    } else video.pause();
  }

  async function autoplay() {
    if (calm) return;
    try {
      await video.play();
    } catch (e) {
      // Only a refusal is worth a second try; leaving the page also lands here
      if ((e as DOMException).name !== 'NotAllowedError' || !video) return;
      video.muted = true;
      silenced = true;
      try {
        await video.play();
      } catch {
        video.muted = silenced = starting = false;
        return;
      }
    }
    started = true;
    wake(3000); // show the buttons for a moment
  }

  $effect(() => {
    untrack(autoplay);
  });

  function ended() {
    if (document.fullscreenElement) document.exitFullscreen();
    started = starting = false;
    video.load(); // back to the still
  }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen();
    else (video as any).webkitEnterFullscreen?.(); // iPhone
  }

  // The time only updates about four times a second; follow it per frame so the line runs smoothly
  $effect(() => {
    if (paused) return;
    let raf = requestAnimationFrame(function tick() {
      time = video.currentTime;
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  });

  // Moving on to the stills pauses the film
  $effect(() => {
    const seen = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio < 0.25 && !video.paused) video.pause();
    }, { threshold: [0, 0.25] });
    seen.observe(box);
    return () => {
      seen.disconnect();
      clearTimeout(timer);
    };
  });
</script>

<div
  class="film"
  class:asleep={started && !shown}
  bind:this={box}
  role="group"
  aria-label={title}
  onpointermove={() => wake()}
  onfocusin={() => wake()}
>
  <!-- svelte-ignore a11y_media_has_caption (no speech) -->
  <video
    bind:this={video}
    bind:paused
    bind:muted
    bind:duration
    {src}
    poster={(starting && firstFrame) || displaySrc(poster)}
    playsinline
    preload="auto"
    onended={ended}
  ></video>

  <button class="picture" onclick={toggle} aria-label={paused ? `Speel ${title} af` : 'Pauze'}></button>

  {#if !started && !starting}
    <span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg></span>
  {/if}

  <div class="labels">
    <button class="cell current" tabindex="-1" onclick={toggle}>{!started ? `Speel video${length ? ` · ${length}` : ''}` : paused ? 'Afspelen' : 'Pauze'}</button>
    {#if started}
      <button class="cell" onclick={() => (muted = !muted)}>{muted ? 'Geluid aan' : 'Geluid uit'}</button>
      <button class="cell" onclick={fullscreen}>Volledig scherm</button>
    {/if}
  </div>

  {#if started}
    <input
      class="line"
      type="range"
      min="0"
      max={duration || 1}
      step="0.01"
      value={time}
      style:--at="{(time / (duration || 1)) * 100}%"
      oninput={e => (video.currentTime = time = Number(e.currentTarget.value))}
      onkeydown={e => e.stopPropagation()}
      aria-label="Positie in de video"
    />
  {/if}
</div>

<style>
  .film {
    position: relative;
    flex: none;
    height: 100%;
    aspect-ratio: 16 / 9;
    max-width: 100%;
    background: #000;
  }
  .film:fullscreen { width: 100vw; height: 100vh; }
  video {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
  }
  .picture {
    position: absolute;
    inset: 0;
    cursor: pointer;
  }
  .play {
    position: absolute;
    top: 50%;
    left: 50%;
    width: clamp(56px, 14%, 96px);
    aspect-ratio: 1;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--fg);
    pointer-events: none;
    transition: border-radius var(--speed) var(--ease);
  }
  .play svg { display: block; width: 50%; margin: 25%; fill: var(--bg); }
  /* The same circle-to-square as the dots elsewhere on the site */
  @media (hover: hover) {
    .film:hover .play { border-radius: 0; }
  }

  .labels {
    position: absolute;
    left: var(--gap);
    right: var(--gap);
    bottom: calc(var(--gap) + 6px);
    display: flex;
    flex-wrap: wrap-reverse;
    gap: 6px;
    pointer-events: none;
  }
  .labels button { pointer-events: auto; cursor: pointer; }

  .line {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 14px;
    margin: 0;
    appearance: none;
    cursor: pointer;
    background: linear-gradient(to right, var(--fg) var(--at), var(--cell) var(--at)) bottom / 100% 3px no-repeat;
  }
  .line::-webkit-slider-thumb { appearance: none; width: 1px; height: 14px; }
  .line::-moz-range-thumb { width: 1px; height: 14px; border: 0; background: none; }

  .labels, .line { transition: opacity var(--speed) var(--ease); }
  .asleep .labels, .asleep .line { opacity: 0; }
  .asleep .labels button { pointer-events: none; }
  .asleep .picture { cursor: none; }
</style>
