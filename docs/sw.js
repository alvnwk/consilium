// Reçoit les notifications de Consilium. Rien n'est mis en cache : le site reste toujours à jour.
self.addEventListener('push', (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(self.registration.showNotification('Consilium', { body: data.body || '', icon: 'icon-192.png', badge: 'icon-192.png', data: { path: data.path || '' } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(`./${event.notification.data?.path || ''}`));
});
