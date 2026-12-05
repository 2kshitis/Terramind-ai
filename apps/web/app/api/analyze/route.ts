import {NextRequest,NextResponse} from "next/server";
export async function POST(req:NextRequest){
 try {const body=await req.text();if(body.length>600000)return NextResponse.json({detail:"Upload too large"},{status:413});
 const r=await fetch((process.env.API_URL??"http://localhost:8000")+"/v1/analyze",{method:"POST",headers:{"content-type":"application/json"},body,signal:AbortSignal.timeout(60000)});return NextResponse.json(await r.json(),{status:r.status});}
 catch{return NextResponse.json({detail:"Analysis unavailable"},{status:503});}
}
