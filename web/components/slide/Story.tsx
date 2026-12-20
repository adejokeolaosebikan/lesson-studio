import type { SlideContent } from "@/lib/designs";
import { isChart, type Story } from "@/lib/story";
import { DataTable } from "./DataTable";
import { Charts } from "./Charts";
import { Reading } from "./Reading";
import { Sequences } from "./Sequences";
import { accent, ink, Label } from "./Stage";

export function StoryBody({scene,kind,beat}: {scene:SlideContent & {placement?:number}; kind:Story; beat:number}) {
  const props = {cards:scene.cards!, beat};
  const headers = scene.subtitle?.split(" | ");
  const table = kind === "table" && headers?.length === 2;
  const n = props.cards.length;
  return <svg viewBox="0 0 960 540" width="100%" height="100%" style={{position:"absolute",inset:0,fontFamily:"var(--t-body)"}}>
    <g transform={`translate(0 ${(scene.placement ?? 0)/2})`}>
      <Label x={56} y={24} w={750} h={scene.subtitle && !table?46:76} size={scene.heading.length>34?25:31} bold color={ink}>{scene.heading}</Label>
      {scene.subtitle && !table && <Label x={56} y={70} w={845} h={31} size={16}>{scene.subtitle}</Label>}
      {props.cards.map((_,i)=><rect key={i} x={900-(n-i)*16} y={47} rx={3} width={12} height={6}
        fill={i<beat?accent:"var(--t-line)"}/>)}
      {kind === "table" ? <DataTable headers={table ? headers : ["Row", "Value"]} {...props}/> :
        isChart(kind) ? <Charts kind={kind} {...props}/> :
        ["timeline","process","cycle","stack","decision"].includes(kind) ? <Sequences kind={kind} {...props}/> :
        <Reading kind={kind} {...props}/>}
    </g>
  </svg>;
}
