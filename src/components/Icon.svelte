<script lang="ts">
  export let name: 'sound' | 'muted' | 'help' | 'pause' | 'play' | 'arrow' | 'lock' | 'close' | 'restart' | 'home' | 'moon' | 'check';
  export let size = 20;
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'sound'}
    <path d="M11 5 6.5 9H3v6h3.5l4.5 4V5Z" />
    <path d="M15 9.5a4 4 0 0 1 0 5M17.8 7a7.5 7.5 0 0 1 0 10" />
  {:else if name === 'muted'}
    <path d="M11 5 6.5 9H3v6h3.5l4.5 4V5Z" />
    <path d="m16 10 5 5m0-5-5 5" />
  {:else if name === 'help'}
    <circle cx="12" cy="12" r="9" />
    <path d="M9.7 9a2.4 2.4 0 1 1 3.2 2.27c-.9.4-.9 1.1-.9 1.73M12 17h.01" />
  {:else if name === 'pause'}
    <path d="M9 6v12M15 6v12" stroke-width="2.5" />
  {:else if name === 'play'}
    <path d="m9 6 9 6-9 6V6Z" fill="currentColor" stroke="none" />
  {:else if name === 'arrow'}
    <path d="M5 12h14m-5-5 5 5-5 5" />
  {:else if name === 'lock'}
    <rect x="5" y="10" width="14" height="10" rx="3" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" />
  {:else if name === 'close'}
    <path d="m7 7 10 10M17 7 7 17" />
  {:else if name === 'restart'}
    <path d="M4 10a8 8 0 1 1 2 7M4 10V5m0 5h5" />
  {:else if name === 'home'}
    <path d="m4 11 8-7 8 7M6.5 9.5V20h11V9.5M10 20v-6h4v6" />
  {:else if name === 'moon'}
    <path d="M20 15.2A8.5 8.5 0 0 1 8.8 4 8.5 8.5 0 1 0 20 15.2Z" />
  {:else if name === 'check'}
    <path d="m5 12 4 4L19 6" />
  {/if}
</svg>
