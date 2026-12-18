// Monotone Hermite interpolation for joint angles and offsets. Slow down
// at a reversal without pausing at every key or exceeding a drawn limit.
function sample(values, position) {
 const last=values.length-1;
 if(position<=0)return values[0];
 if(position>=last)return values[last];
 const i=Math.floor(position),u=position-i;
 const a=values[i],b=values[i+1],d=b-a;
 const slope=(x,y)=>x*y<=0?0:2*x*y/(x+y);
 const m=i?slope(a-values[i-1],d):0;
 const n=i+1<last?slope(d,values[i+2]-b):0;
 return a+u*(m+u*(3*d-2*m-n+u*(m+n-2*d)));
}
function ease(u){
 u=Math.max(0,Math.min(1,u));
 return u*u*(3-2*u);
}
// Accelerate through the last quarter of anticipation. The release event
// selects key 6 and the recovery clock owns the remaining keys.
function attackKey(frame,last,wind,recovery){
 if(frame<wind){
  const t=frame/wind;
  return t<.75?t*5/.75:5+Math.pow((t-.75)*4,1.7);
 }
 return 6+(last-6)*(frame-wind)/(recovery-1);
}
module.exports={sample,ease,attackKey};
