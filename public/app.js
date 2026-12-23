let token = localStorage.getItem("sds_token") || "";
let currentUser = null, authMode = "login", selectedService = "";
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
$("#year").textContent = new Date().getFullYear();

function modal(id, show=true){ $(id).classList.toggle("show", show); }
function msg(id, text){ $(id).textContent = text; }
async function api(url, options={}) {
  const headers = { "Content-Type":"application/json", ...(options.headers||{}) };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(url, {...options, headers});
  const data = await response.json().catch(()=>({error:"Unexpected server response"}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
function openAuth(mode="login", role="customer"){
  authMode=mode; $("#authTitle").textContent=mode==="login"?"Login":"Create account";
  $("#registerFields").hidden=mode==="login";
  $("#authForm [name=role]").value=role;
  $("#authSubmit").textContent=mode==="login"?"Login":"Submit registration";
  $("#switchAuth").textContent=mode==="login"?"Create an account":"Already registered? Login";
  msg("#authMessage",""); modal("#authModal");
}
$("#loginOpen").onclick=()=>openAuth(); $("#loginOpen2").onclick=()=>openAuth();
$("#switchAuth").onclick=()=>openAuth(authMode==="login"?"register":"login",$("#authForm [name=role]").value);
$("#menuBtn").onclick=()=>$("#nav").classList.toggle("open");
$$("[data-close]").forEach(b=>b.onclick=()=>$$(".modal").forEach(m=>m.classList.remove("show")));
$$(".modal").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)m.classList.remove("show")}));

$("#authForm").onsubmit=async e=>{
  e.preventDefault(); const data=Object.fromEntries(new FormData(e.target).entries());
  try{
    if(authMode==="register"){ const r=await api("/api/register",{method:"POST",body:JSON.stringify(data)}); msg("#authMessage",r.message); }
    else { const r=await api("/api/login",{method:"POST",body:JSON.stringify(data)}); token=r.token;localStorage.setItem("sds_token",token);currentUser=r.user;modal("#authModal",false);await showPortal(); }
  }catch(err){msg("#authMessage",err.message);}
};
$$("[data-role]").forEach(b=>b.onclick=()=>openAuth("register",b.dataset.role));
$$("[data-service]").forEach(b=>b.onclick=()=>{
  selectedService=b.dataset.service;$("#serviceTitle").textContent=selectedService;
  msg("#serviceMessage","");modal("#serviceModal");
});
$("#serviceForm").onsubmit=async e=>{
  e.preventDefault();if(!token){modal("#serviceModal",false);openAuth();return;}
  const data=Object.fromEntries(new FormData(e.target).entries());data.service=selectedService;
  try{const r=await api("/api/applications",{method:"POST",body:JSON.stringify(data)});msg("#serviceMessage",r.message+" Reference: "+r.application._id);}
  catch(err){msg("#serviceMessage",err.message);}
};
$("#payOpen").onclick=()=>{if(!token){openAuth();return;}msg("#payMessage","");modal("#payModal");};
$("#payForm").onsubmit=async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(e.target).entries());
  try{const r=await api("/api/payments/order",{method:"POST",body:JSON.stringify(data)});msg("#payMessage","Order created: "+r.orderId+". Complete checkout using the configured Razorpay checkout integration.");}
  catch(err){msg("#payMessage",err.message);}
};
async function showPortal(){
  try{
    const r=await api("/api/me");currentUser=r.user;
    $("#portalName").textContent=currentUser.role==="admin"?"Super Admin Dashboard":currentUser.role+" Dashboard";
    $("#portalUser").textContent=currentUser.name+" · "+currentUser.email+" · "+currentUser.status;
    $("#loadUsers").hidden=currentUser.role!=="admin";
    $("#stats").innerHTML=`<div class="stat"><b>${currentUser.role.toUpperCase()}</b><small>Account role</small></div><div class="stat"><b>${currentUser.status}</b><small>Account status</small></div><div class="stat"><b>—</b><small>Live UTI access</small></div>`;
    $("#portalData").textContent="Welcome, "+currentUser.name+". Use the buttons above to view records.";
    modal("#portalModal");
    if(currentUser.role==="admin"){const a=await api("/api/admin/overview");$("#stats").innerHTML+=`<div class="stat"><b>${a.users}</b><small>Total users</small></div><div class="stat"><b>${a.applications}</b><small>Applications</small></div><div class="stat"><b>₹${a.paidAmountRupees}</b><small>Verified payments</small></div>`;}
  }catch(e){token="";localStorage.removeItem("sds_token");openAuth();}
}
$("#loginOpen").textContent=token?"Dashboard":"Login";
if(token) $("#loginOpen").onclick=showPortal;
$("#loadApps").onclick=async()=>{try{const r=await api("/api/applications");$("#portalData").textContent=JSON.stringify(r.applications,null,2);}catch(e){$("#portalData").textContent=e.message;}};
$("#loadPayments").onclick=async()=>{try{const r=await api("/api/payments/history");$("#portalData").textContent=JSON.stringify(r.payments,null,2);}catch(e){$("#portalData").textContent=e.message;}};
$("#loadUsers").onclick=async()=>{try{const r=await api("/api/admin/users");$("#portalData").textContent=JSON.stringify(r.users,null,2);}catch(e){$("#portalData").textContent=e.message;}};
$("#logoutBtn").onclick=()=>{token="";currentUser=null;localStorage.removeItem("sds_token");modal("#portalModal",false);$("#loginOpen").textContent="Login";$("#loginOpen").onclick=()=>openAuth();};
