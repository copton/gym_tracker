<script lang="ts">
  import { isPersisted } from '../lib/storage';

  const built = new Date(__BUILD_TIME__).toLocaleString();
  const standalone = matchMedia('(display-mode: standalone)').matches;
  let persisted: boolean | null = $state(null);

  isPersisted().then((p) => (persisted = p));
</script>

<section class="card">
  <h2>About</h2>
  <ul class="entries">
    <li><span class="t">Build</span><span class="v">{built}</span></li>
    <li><span class="t">Installed app</span><span class="v">{standalone ? 'yes' : 'no (browser tab)'}</span></li>
    <li>
      <span class="t">Persistent storage</span>
      <span class="v">{persisted === null ? '…' : persisted ? 'yes' : 'no'}</span>
    </li>
  </ul>
  <p class="hint">Data stays on this device. Nothing is sent to a server.</p>
</section>
