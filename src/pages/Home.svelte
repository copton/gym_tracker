<script lang="ts">
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
</script>

<section class="card">
  <h2>Gym Tracker</h2>
  <p>Hello, world! 🏋️</p>
  <p class="hint">{today} · Nothing to track yet. Features come next.</p>
</section>
