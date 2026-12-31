(() => {
  const button = document.getElementById('installApp');
  const dialog = document.getElementById('installHelp');
  const instructions = document.getElementById('installInstructions');
  const standalone = matchMedia('(display-mode: standalone)');
  let installPrompt = null;
  const update = () => { button.hidden = standalone.matches || navigator.standalone === true; };
  update();
  standalone.addEventListener('change', update);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    update();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    button.hidden = true;
    if (dialog.open) dialog.close();
  });
  document.getElementById('closeInstall').addEventListener('click', () => dialog.close());
  button.addEventListener('click', async () => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === 'accepted') button.hidden = true;
        return;
      } catch { /* Offer browser instructions if the prompt fails. */ }
    }
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    instructions.textContent = apple
      ? 'Abre Day2day en Safari, toca Compartir y elige Añadir a pantalla de inicio.'
      : 'Abre el menú de Chrome (⋮) y elige Instalar aplicación o Añadir a pantalla de inicio. Si no aparece, abre el enlace en Chrome directamente y recarga.';
    if (!dialog.open) dialog.showModal();
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', {scope:'./'}).catch(error => {
      console.warn('No se pudo iniciar el modo instalable de Day2day:', error);
    });
  }
})();
