import {NextResponse} from "next/server";
export async function GET(){
 try {const r=await fetch((process.env.API_URL??"http://localhost:8000")+"/v1/areas",{cache:"no-store",signal:AbortSignal.timeout(5000)});return NextResponse.json(await r.json(),{status:r.status});}
 catch{return NextResponse.json({detail:"API unavailable"},{status:503});}
}
