export type FrameRow={
  id:string,owner:string,campaign:string,contact:string,group:string,state:string,purpose:string,late:boolean
}
export type Frame={label:string,at:number,rows:FrameRow[],stopCalls:number,reads:number,harm:number}
export function recover():{
  mode:'SIMULATED',run:string,frames:Frame[],exit:number,committed:number,uncertain:number,jobs:number,duplicates:number
}
export function trial(kind:string,meterFactory?:(kind:string,branch:string)=>{
  admit:(owner:string,attempt:number)=>void,receipt:(owner:string,attempt:number,code:number)=>void,
  count:()=>number,close:()=>void
}):unknown
