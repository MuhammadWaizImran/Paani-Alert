self.addEventListener('push',event=>{
 const data=event.data?.json()||{}
 event.waitUntil(self.registration.showNotification('Paani Alert',{
  body:data.title||'Open the app for an update',tag:data.tag||'paani',icon:'/paani/icon-192.png',
  data:{url:'/notifications.html'}
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil(self.clients.openWindow('/notifications.html'))
})
