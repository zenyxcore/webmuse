/* Compradores reais do MVP, informados pelo responsável pelo WebMuse.
   Sem horários ou alegações de recência fabricados. */
(function(){
  'use strict';
  var buyers = [{"name": "Rogério", "city": "São Paulo", "avatar": "assets/compradores/rogerio.webp", "position": "center 25%"}, {"name": "Caio", "city": "Rio de Janeiro", "avatar": "assets/compradores/caio.webp", "position": "center 18%"}, {"name": "Thamires", "city": "Goiânia", "avatar": "assets/compradores/thamires.webp", "position": "center 30%"}, {"name": "Letícia", "city": "Porto Alegre", "avatar": "assets/compradores/leticia.webp", "position": "center 40%"}, {"name": "Murilo", "city": "Maranhão", "avatar": "assets/compradores/murilo.webp", "position": "center 25%"}, {"name": "Elder", "city": "Rio de Janeiro", "avatar": "assets/compradores/elder.webp", "position": "center 35%"}, {"name": "Santiago", "city": "Bahia", "avatar": "assets/compradores/santiago.webp", "position": "center 35%"}];
  var toast = document.getElementById('purchaseToast');
  if(!toast) return;
  var avatar = document.getElementById('purchaseAvatar');
  var name = document.getElementById('purchaseName');
  var city = document.getElementById('purchaseCity');
  var index = 0;
  var timer = null;
  var started = false;
  var firstDelay = 14000;
  function schedule(callback, delay){clearTimeout(timer);timer = setTimeout(callback, delay);}
  function hide(){
    toast.classList.remove('purchase-toast-visible');
    toast.setAttribute('aria-hidden','true');
    index = (index + 1) % buyers.length;
    schedule(show, 26800);
  }
  function show(){
    if(document.hidden){schedule(show,1000);return;}
    var buyer = buyers[index];
    avatar.src = buyer.avatar;
    avatar.style.objectPosition = buyer.position;
    name.textContent = buyer.name;
    city.textContent = ' de ' + buyer.city;
    toast.setAttribute('aria-hidden','false');
    toast.classList.add('purchase-toast-visible');
    started = true;
    schedule(hide,5200);
    var preload = new Image();
    preload.src = buyers[(index + 1) % buyers.length].avatar;
  }
  document.addEventListener('visibilitychange',function(){
    if(document.hidden){
      clearTimeout(timer);
      toast.classList.remove('purchase-toast-visible');
      toast.setAttribute('aria-hidden','true');
    }else{schedule(show,started ? 32000 : firstDelay);}
  });
  window.addEventListener('pagehide',function(){clearTimeout(timer);});
  window.addEventListener('pageshow',function(event){if(event.persisted) schedule(show,firstDelay);});
  schedule(show,firstDelay);
})();
