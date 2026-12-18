import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowDownToLine, ArrowRight, BookOpen, Boxes, Check, ChevronDown, ChevronRight,
  CircleHelp, ClipboardList, Compass, Download, Factory, Filter, Hammer, Layers3, Menu,
  FolderOpen, Package, Search, Settings2, ShieldCheck, Sparkles, Swords, X,
} from "lucide-react";
import { loadPlannerData, type PlannerData } from "./lib/dataset";
import type { KnowledgeItem, KnowledgeRecipe } from "../packages/knowledge-graph/src/schema";
import type { CanonicalQuest } from "../packages/quest-engine/src/schema";
import { exportQuestJson, importQuestJson } from "../packages/quest-export/json/index";
import { importLocalModpack } from "./lib/local-import";
import { inspectLocalModpackPath, type LocalHostInspection } from "./lib/local-host";

type Page = "overview" | "quests" | "items" | "recipes" | "planner";
const navigation: { id: Page; label: string; icon: typeof Compass }[] = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "quests", label: "Quest board", icon: ClipboardList },
  { id: "items", label: "Item catalogue", icon: Package },
  { id: "recipes", label: "Recipe book", icon: BookOpen },
  { id: "planner", label: "Crafting planner", icon: Hammer },
];

export default function App() {
  const [data, setData] = useState<PlannerData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<Page>("overview");
  const [query, setQuery] = useState("");
  const [selectedItem, setSelectedItem] = useState("");
  const [targetItem, setTargetItem] = useState("minecraft:iron_ingot");
  const [completed, setCompleted] = useState<string[]>([]);
  const [mobileNav, setMobileNav] = useState(false);
  const [importedQuests, setImportedQuests] = useState<CanonicalQuest[] | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [folderImportNote, setFolderImportNote] = useState("");
  const [folderImportError, setFolderImportError] = useState("");
  const [instancePath, setInstancePath] = useState("");
  const [pathInspection, setPathInspection] = useState<LocalHostInspection | null>(null);
  const [pathLoading, setPathLoading] = useState(false);

  useEffect(() => {
    loadPlannerData().then(setData).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason))).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    try { setCompleted(JSON.parse(localStorage.getItem("v6-completed-quests") ?? "[]") as string[]); } catch { setCompleted([]); }
  }, []);
  useEffect(() => { localStorage.setItem("v6-completed-quests", JSON.stringify(completed)); }, [completed]);
  useEffect(() => { folderInput.current?.setAttribute("webkitdirectory", ""); folderInput.current?.setAttribute("directory", ""); }, []);

  const quests = importedQuests ?? data?.opportunities.quests ?? [];
  const pageTitle = navigation.find((entry) => entry.id === page)?.label ?? "Overview";
  const toggleQuest = (id: string) => setCompleted((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  const exportJson = () => {
    const content = exportQuestJson({ schemaVersion: "1.0", quests });
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "valhelsia-6-quests.json"; anchor.click();
    URL.revokeObjectURL(url);
  };
  const importFolder = async (files: FileList | null) => {
    if (!files?.length || !data) return;
    setFolderImportError("");
    try {
      const result = await importLocalModpack(files, data);
      setData(result.data);
      setFolderImportNote(`${result.folderName}: ${result.sourceType.replaceAll("-", " ")} · ${result.jarCount} JARs detected${result.usedLocalDataset ? " · local item/recipe dataset loaded" : ""}`);
      setFolderImportError(result.notes.join(" "));
      setPage("overview");
    } catch (reason) {
      setFolderImportError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const inspectPath = async () => {
    if (!instancePath.trim()) { setFolderImportError("Enter an absolute path to a Minecraft instance or modpack folder."); return; }
    setPathLoading(true); setFolderImportError(""); setPathInspection(null);
    try {
      const result = await inspectLocalModpackPath(instancePath.trim());
      setPathInspection(result);
      setData((current) => current ? { ...current, dataset: { ...current.dataset, modpack: { ...(result.identity ?? current.dataset.modpack), mods: result.mods.map(({ id, version }) => ({ id, ...(version ? { version } : {}) })) } } } : current);
      setFolderImportNote(`${result.instancePath} · ${result.mods.length} mods inspected · ${result.datapacks.packs.length} datapacks scanned`);
      setPage("overview");
    } catch (reason) { setFolderImportError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setPathLoading(false); }
  };

  const importJson = async (file?: File) => {
    if (!file) return;
    try {
      const doc = importQuestJson(await file.text());
      setImportedQuests(doc.quests);
      setPage("quests");
    } catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); }
  };

  if (loading) return <LoadingScreen />;
  if (error || !data) return <div className="fatal"><CircleHelp size={32}/><h1>Planner data could not be loaded</h1><p>{error}</p><button className="button primary" onClick={() => location.reload()}>Retry</button></div>;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><Layers3 size={21}/></div><div><strong>VALHELSIA <span>6</span></strong><small>MODPACK INTELLIGENCE</small></div><button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18}/></button></div>
        <div className="pack-selector"><div className="pack-orb">V6</div><div><b>{data.dataset.modpack.name}</b><small>Minecraft {data.dataset.modpack.minecraftVersion} · {data.dataset.modpack.loader.id}</small></div><ChevronDown size={15}/></div>
        <div className="nav-label">WORKSPACE</div>
        <nav>{navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-link ${page === id ? "active" : ""}`} onClick={() => { setPage(id); setMobileNav(false); }}><Icon size={18}/><span>{label}</span>{id === "quests" && <em>{quests.length}</em>}</button>)}</nav>
        <div className="sidebar-bottom"><div className="data-status"><span className="status-dot"/><div><b>Dataset connected</b><small>{data.dataset.items.length.toLocaleString()} items indexed</small></div></div><div className="sidebar-footer">VALHELSIA INTELLIGENCE <span>v0.1.0</span></div></div>
      </aside>
      {mobileNav && <button className="scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation"/>}
      <main className="main-area">
        <header className="topbar"><button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={19}/></button><div className="breadcrumbs">VALHELSIA 6 <ChevronRight size={14}/> <b>{pageTitle.toUpperCase()}</b></div><div className="top-actions"><div className="global-search"><Search size={16}/><input value={query} onChange={(event) => { setQuery(event.target.value); if (page === "overview") setPage("items"); }} placeholder="Search items, recipes..." /><kbd>⌘ K</kbd></div><span className="top-divider"/><button className="icon-button" title="Import local modpack folder" onClick={() => folderInput.current?.click()}><FolderOpen size={18}/></button><input ref={folderInput} className="folder-input" type="file" multiple onChange={(event) => { void importFolder(event.target.files); event.target.value = ""; }} aria-label="Select a local modpack folder"/><button className="icon-button" title="Export quests as JSON" onClick={exportJson}><Download size={18}/></button><label className="icon-button import-button" title="Import quest JSON"><ArrowDownToLine size={18}/><input type="file" accept="application/json,.json" onChange={(event) => void importJson(event.target.files?.[0])}/></label></div></header>
        <div className="page-content"><section className="path-import-panel"><div><b>Local instance path</b><small>Node host · JAR metadata inspection</small></div><input value={instancePath} onChange={(event) => setInstancePath(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void inspectPath(); }} placeholder="/path/to/.minecraft or modpack instance" aria-label="Local Minecraft instance path"/><button className="button secondary" onClick={() => void inspectPath()} disabled={pathLoading}>{pathLoading ? "Inspecting…" : "Inspect path"}</button></section>{pathInspection && <section className="path-inspection-results"><div className="path-result-stats"><span><b>{pathInspection.mods.length}</b> mods inspected</span><span><b>{pathInspection.datapacks.packs.length}</b> datapacks</span><span><b>{pathInspection.datapacks.recipes}</b> datapack recipes</span><span><b>{pathInspection.datapacks.tags}</b> datapack tags</span></div><div className="path-mod-list">{pathInspection.mods.slice(0, 30).map((mod) => <div key={`${mod.id}:${mod.archivePath}`}><b>{mod.name ?? mod.id}</b><small>{mod.id} · {mod.version ?? "version unknown"} · {mod.format}</small></div>)}</div>{pathInspection.mods.length > 30 && <small>Showing 30 of {pathInspection.mods.length} detected mods.</small>}</section>}{(folderImportNote || folderImportError) && <div className={`import-notice ${folderImportError ? "has-warning" : ""}`}><FolderOpen size={15}/><span>{folderImportNote}{folderImportError ? ` — ${folderImportError}` : ""}</span><button className="icon-button" onClick={() => { setFolderImportNote(""); setFolderImportError(""); }} aria-label="Dismiss import notice"><X size={15}/></button></div>}
          {page === "overview" && <Overview data={data} quests={quests} completed={completed} onNavigate={setPage} onSelectItem={(id) => { setSelectedItem(id); setPage("items"); }} />}
          {page === "quests" && <QuestBoard quests={quests} completed={completed} onToggle={toggleQuest} query={query} onClearQuery={() => setQuery("")} />}
          {page === "items" && <ItemCatalogue data={data} query={query} onQuery={setQuery} selectedItem={selectedItem} onSelect={setSelectedItem} />}
          {page === "recipes" && <RecipeBook data={data} query={query} />}
          {page === "planner" && <CraftingPlanner data={data} target={targetItem} onTarget={setTargetItem} />}
        </div>
      </main>
    </div>
  );
}

function LoadingScreen() {
  return <div className="loading-screen"><div className="brand-mark"><Layers3 size={23}/></div><div className="loader"/><b>Indexing Valhelsia 6</b><p>Loading item catalogue, recipes, and progression graph...</p></div>;
}

function Overview({ data, quests, completed, onNavigate, onSelectItem }: { data: PlannerData; quests: CanonicalQuest[]; completed: string[]; onNavigate: (page: Page) => void; onSelectItem: (id: string) => void }) {
  const topItems = data.dataset.items.filter((item) => item.kind === "item").slice(0, 6);
  const stages = new Map<number, number>();
  data.progression.nodes.forEach((node) => { if (node.stage !== null) stages.set(node.stage, (stages.get(node.stage) ?? 0) + 1); });
  const recipeTypes = new Map<string, number>();
  data.dataset.recipes.forEach((recipe) => recipeTypes.set(recipe.type, (recipeTypes.get(recipe.type) ?? 0) + 1));
  return <div className="view-stack">
    <section className="welcome-panel"><div className="welcome-copy"><div className="eyebrow"><Sparkles size={13}/> YOUR WORLD, DECODED</div><h1>Plan your next<br/><span>great adventure.</span></h1><p>Explore every item, trace crafting chains, and turn progression into achievable quests.</p><div className="welcome-actions"><button className="button primary" onClick={() => onNavigate("quests")}>Explore quest board <ArrowRight size={16}/></button><button className="button ghost-light" onClick={() => onNavigate("planner")}>Open crafting planner</button></div></div><div className="welcome-art"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-core"><Swords size={56}/></div><div className="art-chip chip-a"><Package size={15}/> 12k+ items</div><div className="art-chip chip-b"><Factory size={15}/> Recipe graph</div><div className="art-chip chip-c"><ShieldCheck size={15}/> Quest ready</div></div><div className="welcome-foot"><span>MODPACK</span><b>VALHELSIA 6</b><i/><span>LOADER</span><b>FORGE</b><i/><span>VERSION</span><b>1.20.1</b></div></section>
    <section className="stats-grid">
      <Stat icon={Package} label="Indexed items" value={data.dataset.items.filter((item) => item.kind === "item").length.toLocaleString()} note="Across all namespaces"/>
      <Stat icon={Factory} label="Known recipes" value={data.dataset.recipes.length.toLocaleString()} note="Crafting & processing"/>
      <Stat icon={ClipboardList} label="Quest opportunities" value={quests.length.toLocaleString()} note="Generated from progression"/>
      <Stat icon={Activity} label="Completed quests" value={completed.length.toString()} note={`${Math.max(0, quests.length - completed.length)} remaining`}/>
    </section>
    <div className="section-heading"><div><div className="eyebrow">YOUR PROGRESSION</div><h2>World intelligence</h2></div><button className="text-button" onClick={() => onNavigate("planner")}>Open progression planner <ArrowRight size={15}/></button></div>
    <div className="dashboard-grid">
      <section className="panel progression-panel"><div className="panel-heading"><div><h3>Crafting progression</h3><p>Items mapped by inferred crafting stage</p></div><span className="panel-icon"><Activity size={17}/></span></div><div className="stage-bars">{[...stages.entries()].sort(([a],[b]) => a-b).slice(0,8).map(([stage,count]) => <div className="stage-row" key={stage}><span>Stage {stage}</span><div className="bar-track"><div className="bar-fill" style={{width:`${Math.max(4,count/Math.max(...stages.values())*100)}%`}}/></div><b>{count.toLocaleString()}</b></div>)}</div><div className="panel-bottom-note"><span className="status-dot"/> {data.progression.nodes.length.toLocaleString()} progression nodes analysed</div></section>
      <section className="panel quick-panel"><div className="panel-heading"><div><h3>Quick access</h3><p>Jump back into your workflow</p></div><span className="panel-icon"><Compass size={17}/></span></div><button className="quick-link" onClick={() => onNavigate("items")}><span className="quick-icon"><Package size={17}/></span><span><b>Browse item catalogue</b><small>Search by name, ID, or mod</small></span><ArrowRight size={16}/></button><button className="quick-link" onClick={() => onNavigate("recipes")}><span className="quick-icon"><BookOpen size={17}/></span><span><b>Explore recipes</b><small>Inspect ingredients and outputs</small></span><ArrowRight size={16}/></button><button className="quick-link" onClick={() => onNavigate("quests")}><span className="quick-icon"><ClipboardList size={17}/></span><span><b>Review quest opportunities</b><small>Track suggested objectives</small></span><ArrowRight size={16}/></button></section>
    </div>
    <div className="section-heading compact"><div><div className="eyebrow">DISCOVER</div><h2>Popular catalogue entries</h2></div><button className="text-button" onClick={() => onNavigate("items")}>View all items <ArrowRight size={15}/></button></div>
    <div className="item-strip">{topItems.map((item) => <button className="mini-item" key={item.id} onClick={() => onSelectItem(item.id)}><ItemGlyph id={item.id}/><span><b>{displayName(item)}</b><small>{item.modId}</small></span><ChevronRight size={15}/></button>)}</div>
  </div>;
}

function Stat({ icon: Icon, label, value, note }: { icon: typeof Package; label: string; value: string; note: string }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={17}/></span></div><strong>{value}</strong><small>{note}</small></div>;
}

function QuestBoard({ quests, completed, onToggle, query, onClearQuery }: { quests: CanonicalQuest[]; completed: string[]; onToggle: (id: string) => void; query: string; onClearQuery: () => void }) {
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const filtered = quests.filter((quest) => {
    const matchesQuery = !query || `${quest.title} ${quest.id} ${quest.category ?? ""} ${quest.objectives.map((objective) => objective.target).join(" ")}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "all" || (filter === "completed" ? completed.includes(quest.id) : filter === "open" ? !completed.includes(quest.id) : quest.difficulty === filter);
    return matchesQuery && matchesFilter;
  });
  const done = quests.filter((quest) => completed.includes(quest.id)).length;
  return <div className="view-stack"><PageIntro eyebrow="PROGRESSION SYSTEM" title="Quest board" description="Crafting opportunities derived from the modpack's recipe graph. Review the objective paths and track your progress." action={<button className="button secondary" onClick={() => downloadJson({schemaVersion:"1.0",quests}, "valhelsia-6-quests.json")}><Download size={15}/> Export JSON</button>}/><div className="quest-summary"><div><span>QUESTS COMPLETED</span><strong>{done}<small> / {quests.length}</small></strong></div><div className="quest-progress"><div className="bar-track"><div className="bar-fill" style={{width:`${quests.length ? done/quests.length*100 : 0}%`}}/></div><small>{quests.length ? Math.round(done/quests.length*100) : 0}% progression</small></div><div className="quest-summary-icon"><ShieldCheck size={27}/></div></div><div className="toolbar"><div className="filter-tabs">{[["all","All quests"],["open","To do"],["completed","Completed"],["easy","Easy"],["normal","Normal"],["hard","Hard"]].map(([value,label])=><button key={value} className={filter===value?"selected":""} onClick={()=>setFilter(value)}>{label}</button>)}</div><span className="result-count">{filtered.length} RESULTS</span></div>{query && <div className="query-chip">Searching: “{query}” <button onClick={onClearQuery}><X size={13}/></button></div>}<div className="quest-list">{filtered.slice(0,100).map((quest,index)=><QuestCard key={quest.id} quest={quest} index={index} done={completed.includes(quest.id)} expanded={expanded===quest.id} onToggle={()=>onToggle(quest.id)} onExpand={()=>setExpanded(expanded===quest.id?null:quest.id)}/>)}</div>{filtered.length>100&&<p className="muted center">Showing the first 100 matches. Refine your search to narrow the list.</p>}{filtered.length===0&&<EmptyState title="No quests found" description="Try another search or change the selected filter."/>}</div>;
}

function QuestCard({quest,index,done,expanded,onToggle,onExpand}:{quest:CanonicalQuest;index:number;done:boolean;expanded:boolean;onToggle:()=>void;onExpand:()=>void}) {
  const stage = quest.progressionStage?.replace("stage_","Stage ") ?? "Unranked";
  return <article className={`quest-card ${done?"quest-done":""}`}><button className="quest-check" onClick={onToggle} aria-label={done?"Mark quest incomplete":"Mark quest complete"}>{done&&<Check size={15}/>}</button><div className="quest-number">{String(index+1).padStart(2,"0")}</div><div className="quest-main"><div className="quest-meta"><span className="category-tag">{quest.category ?? "General"}</span><span>{stage}</span><span className={`difficulty difficulty-${quest.difficulty??"normal"}`}>{quest.difficulty??"normal"}</span></div><h3>{quest.title}</h3><p>{quest.description}</p>{expanded&&<div className="quest-details"><b>Primary completion path</b>{quest.objectives.map((objective)=><div className="objective-row" key={objective.id}><Check size={14}/><span>{objective.description ?? objective.target}</span><small>{objective.type.replaceAll("_"," ")}</small></div>)}{quest.alternativeCompletion?.map((group,i)=><div className="alternative" key={i}><b>Alternative path {i+1}</b>{group.map((objective)=><div className="objective-row" key={objective.id}><ArrowRight size={14}/><span>{objective.description ?? objective.target}</span></div>)}</div>)}{quest.prerequisites.length>0&&<small>Prerequisites: {quest.prerequisites.map((entry)=>entry.questId).join(", ")}</small>}<div className="confidence"><span>Source confidence</span><b>{Math.round(quest.metadata.confidence*100)}%</b><div className="bar-track"><div className="bar-fill" style={{width:`${quest.metadata.confidence*100}%`}}/></div></div></div>}</div><div className="quest-side"><span className="review-status">{quest.metadata.reviewStatus}</span><button className="icon-button" onClick={onExpand} aria-label={expanded?"Collapse details":"Expand details"}>{expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}</button></div></article>;
}

function ItemCatalogue({data,query,onQuery,selectedItem,onSelect}:{data:PlannerData;query:string;onQuery:(value:string)=>void;selectedItem:string;onSelect:(id:string)=>void}) {
  const [modFilter,setModFilter] = useState("all");
  const [kindFilter,setKindFilter] = useState("item");
  const mods = useMemo(()=>[...new Set(data.dataset.items.filter((item)=>item.kind==="item").map((item)=>item.modId))].sort(),[data]);
  const filtered = useMemo(()=>data.dataset.items.filter((item)=>{
    if(item.kind!==kindFilter) return false;
    if(modFilter!=="all"&&item.modId!==modFilter) return false;
    return !query||`${item.id} ${item.displayName??""} ${item.modId}`.toLowerCase().includes(query.toLowerCase());
  }),[data,kindFilter,modFilter,query]);
  const selected = data.dataset.items.find((item)=>item.id===selectedItem);
  const relatedRecipes = selected?data.dataset.recipes.filter((recipe)=>recipe.outputs.some((output)=>output.id===selected.id)||recipe.inputs.some((input)=>input.id===selected.id)).slice(0,12):[];
  return <div className="view-stack"><PageIntro eyebrow="KNOWLEDGE CATALOGUE" title="Item catalogue" description="Search the complete item index, filter by mod namespace, and inspect where an item appears in the recipe graph."/><div className="catalogue-layout"><section className="panel catalogue-panel"><div className="catalogue-controls"><div className="local-search"><Search size={16}/><input value={query} onChange={(event)=>onQuery(event.target.value)} placeholder="Filter catalogue..." aria-label="Filter catalogue"/></div><div className="select-wrap"><Filter size={14}/><select value={kindFilter} onChange={(e)=>setKindFilter(e.target.value)}><option value="item">Items</option><option value="tag">Tags</option><option value="unknown">Unknown references</option></select></div><div className="select-wrap"><select value={modFilter} onChange={(e)=>setModFilter(e.target.value)}><option value="all">All mods</option>{mods.map((mod)=><option key={mod} value={mod}>{mod}</option>)}</select></div></div><div className="catalogue-list"><div className="list-caption">{filtered.length.toLocaleString()} MATCHING ENTRIES</div>{filtered.slice(0,250).map((item)=><button className={`catalogue-row ${selectedItem===item.id?"chosen":""}`} key={item.id} onClick={()=>onSelect(item.id)}><ItemGlyph id={item.id}/><span><b>{displayName(item)}</b><small>{item.id}</small></span><em>{item.modId}</em></button>)}{filtered.length>250&&<p className="muted center">Showing 250 results. Narrow the search to find a specific entry.</p>}{filtered.length===0&&<EmptyState title="No matching entries" description="Try another item name, namespace, or mod filter."/>}</div></section><aside className="panel item-detail">{selected?<><div className="detail-top"><ItemGlyph id={selected.id} large/><span className="category-tag">{selected.kind}</span></div><h2>{displayName(selected)}</h2><code>{selected.id}</code><div className="detail-fields"><DetailField label="Namespace" value={selected.namespace}/><DetailField label="Mod" value={selected.modId}/><DetailField label="Recipe references" value={relatedRecipes.length.toString()}/><DetailField label="Progression stage" value={data.progression.nodes.find((node)=>node.itemId===selected.id)?.stage?.toString()??"Not inferred"}/></div><h4>Tags</h4><div className="tag-cloud">{selected.tags.length?selected.tags.slice(0,20).map((tag)=><span key={tag}>{tag}</span>):<small className="muted">No tags recorded</small>}</div><h4>Recipe connections</h4>{relatedRecipes.length?relatedRecipes.map((recipe)=><div className="related-recipe" key={recipe.id}><Factory size={14}/><span>{recipe.id.split("#")[0]}</span></div>):<p className="muted small">No recipe references found.</p>}</>:<EmptyState title="Select an item" description="Choose an entry from the catalogue to inspect its metadata and recipe connections."/>}</aside></div></div>;
}

function RecipeBook({data,query}:{data:PlannerData;query:string}) {
  const [type,setType]=useState("all");
  const [expanded,setExpanded]=useState<string|null>(null);
  const types=[...new Set(data.dataset.recipes.map((recipe)=>recipe.type))].sort();
  const filtered=data.dataset.recipes.filter((recipe)=>(type==="all"||recipe.type===type)&&(!query||`${recipe.id} ${recipe.type} ${recipe.machineId??""} ${recipe.inputs.map((i)=>i.id).join(" ")} ${recipe.outputs.map((i)=>i.id).join(" ")}`.toLowerCase().includes(query.toLowerCase())));
  return <div className="view-stack"><PageIntro eyebrow="CRAFTING KNOWLEDGE" title="Recipe book" description="Inspect extracted crafting and processing recipes, their ingredient requirements, and resulting items."/><div className="recipe-toolbar"><div className="select-wrap"><Filter size={14}/><select value={type} onChange={(e)=>setType(e.target.value)}><option value="all">All recipe types</option>{types.map((value)=><option key={value} value={value}>{value.replace("minecraft:","")}</option>)}</select></div><span className="result-count">{filtered.length.toLocaleString()} RECIPES</span></div><div className="recipe-grid">{filtered.slice(0,120).map((recipe)=><RecipeCard key={recipe.id} recipe={recipe} expanded={expanded===recipe.id} onToggle={()=>setExpanded(expanded===recipe.id?null:recipe.id)}/>)}</div>{filtered.length>120&&<p className="muted center">Showing 120 recipes. Use search to narrow the results.</p>}{filtered.length===0&&<EmptyState title="No recipes found" description="Try a different search term or recipe type."/>}</div>;
}

function RecipeCard({recipe,expanded,onToggle}:{recipe:KnowledgeRecipe;expanded:boolean;onToggle:()=>void}) {
  return <article className="recipe-card"><button className="recipe-card-head" onClick={onToggle}><span className="recipe-icon"><Factory size={17}/></span><span><b>{recipe.id.split("#")[0]}</b><small>{recipe.type.replace("minecraft:","").replaceAll("_"," ")}</small></span>{expanded?<ChevronDown size={17}/>:<ChevronRight size={17}/>}</button><div className="recipe-io"><div><small>INPUTS</small>{recipe.inputs.slice(0,3).map((input,i)=><span key={i}>{shortId(input.id)} <b>×{input.quantity}</b></span>)}{recipe.inputs.length>3&&<em>+{recipe.inputs.length-3} more</em>}</div><ArrowRight size={15}/><div><small>OUTPUTS</small>{recipe.outputs.slice(0,3).map((output,i)=><span key={i}>{shortId(output.id)} <b>×{output.quantity}</b></span>)}</div></div>{expanded&&<div className="recipe-expanded"><p><b>Machine:</b> {recipe.machineId??"Not specified"}</p><p><b>Recipe ID:</b> <code>{recipe.id}</code></p><p><b>Evidence:</b> {recipe.evidence.map((entry)=>entry.locator).join(", ")}</p><div className="full-ingredients"><div><b>All inputs</b>{recipe.inputs.map((input,i)=><span key={i}>{input.id} × {input.quantity}{input.alternatives?.length? ` (or ${input.alternatives.join(", ")})`:""}</span>)}</div><div><b>All outputs</b>{recipe.outputs.map((output,i)=><span key={i}>{output.id} × {output.quantity}</span>)}</div></div></div>}</article>;
}

function CraftingPlanner({data,target,onTarget}:{data:PlannerData;target:string;onTarget:(value:string)=>void}) {
  const [amount,setAmount]=useState(1);
  const [showRaw,setShowRaw]=useState(true);
  const [query,setQuery]=useState("");
  const candidates=data.dataset.items.filter((item)=>item.kind==="item"&&(!query||`${item.id} ${item.displayName??""}`.toLowerCase().includes(query.toLowerCase()))).slice(0,80);
  const plan=useMemo(()=>buildCraftPlan(data,target,Math.max(1,amount)),[data,target,amount]);
  return <div className="view-stack"><PageIntro eyebrow="DEPENDENCY RESOLVER" title="Crafting planner" description="Choose a target item and quantity. The planner walks backward through available recipes to expose a practical ingredient chain."/><div className="planner-layout"><section className="panel planner-config"><div className="panel-heading"><div><h3>Plan target</h3><p>Set the item you want to produce</p></div><span className="panel-icon"><Settings2 size={17}/></span></div><label className="field-label">SEARCH ITEM</label><div className="local-search"><Search size={16}/><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="e.g. iron ingot"/></div><div className="target-options">{candidates.map((item)=><button key={item.id} className={target===item.id?"target-selected":""} onClick={()=>onTarget(item.id)}><ItemGlyph id={item.id}/><span><b>{displayName(item)}</b><small>{item.id}</small></span>{target===item.id&&<Check size={15}/>}</button>)}</div><label className="field-label quantity-label">TARGET QUANTITY</label><div className="quantity-control"><button onClick={()=>setAmount(Math.max(1,amount-1))}>−</button><input type="number" min="1" max="9999" value={amount} onChange={(e)=>setAmount(Math.min(9999,Math.max(1,Number(e.target.value)||1)))}/><button onClick={()=>setAmount(Math.min(9999,amount+1))}>+</button></div><label className="toggle-row"><input type="checkbox" checked={showRaw} onChange={(e)=>setShowRaw(e.target.checked)}/> Show raw / externally sourced ingredients</label></section><section className="panel plan-output"><div className="panel-heading"><div><h3>Dependency breakdown</h3><p>Preferred recipe path · recursively expanded</p></div><span className="panel-icon"><Hammer size={17}/></span></div><div className="plan-target"><ItemGlyph id={target} large/><div><small>YOUR TARGET</small><b>{shortId(target)}</b><span>Quantity: {amount}</span></div></div><div className="plan-tree">{plan.nodes.map((node)=><div className="plan-node" key={node.key} style={{"--depth":node.depth} as React.CSSProperties}><span className={`tree-marker ${node.kind}`}>{node.kind==="crafted"?<Hammer size={13}/>:<Package size={13}/>}</span><div className="tree-copy"><b>{node.label}</b><small>{node.detail}</small></div><strong>×{node.quantity}</strong></div>)}</div><div className="plan-foot"><span>{plan.recipeCount} recipe steps</span><span>{plan.rawCount} raw inputs</span><span>{plan.warnings.length} warnings</span></div>{plan.warnings.map((warning)=><div className="warning-line" key={warning}><CircleHelp size={14}/>{warning}</div>)}{!showRaw&&<p className="muted small">Raw ingredient rows are still included in this first-pass dependency view.</p>}</section></div></div>;
}

interface PlanNode { key:string; depth:number; kind:"crafted"|"raw"|"tag"; label:string; detail:string; quantity:number }
function buildCraftPlan(data:PlannerData,target:string,quantity:number) {
  const byOutput=new Map<string,KnowledgeRecipe[]>();
  for(const recipe of data.dataset.recipes) for(const output of recipe.outputs) if(!output.isTag&&!output.id.startsWith("#")){const list=byOutput.get(output.id)??[];list.push(recipe);byOutput.set(output.id,list);}
  const nodes:PlanNode[]=[];const warnings:string[]=[];const seen=new Set<string>();let recipeCount=0;let rawCount=0;
  const walk=(id:string,amount:number,depth:number)=>{
    const recipes=byOutput.get(id)??[];
    if(!recipes.length){const tag=id.startsWith("#");nodes.push({key:`${id}-${depth}-${nodes.length}`,depth,kind:tag?"tag":"raw",label:shortId(id),detail:tag?"Tag ingredient · source alternatives not expanded":"No crafting producer found · obtain externally",quantity:amount});rawCount+=1;return;}
    const recipe=recipes[0]!;if(seen.has(id)){warnings.push(`Dependency cycle detected at ${id}; branch stopped.`);nodes.push({key:`cycle-${id}-${depth}`,depth,kind:"raw",label:shortId(id),detail:"Cycle boundary",quantity:amount});return;}
    const output=recipe.outputs.find((entry)=>entry.id===id);const batches=Math.ceil(amount/(output?.quantity??1));recipeCount+=1;nodes.push({key:`${recipe.id}-${depth}`,depth,kind:"crafted",label:shortId(id),detail:`${recipe.type.replace("minecraft:","").replaceAll("_"," ")} · ${recipe.id.split("#")[0]}`,quantity:amount});
    seen.add(id);
    for(const input of recipe.inputs){const required=input.quantity*batches;if(input.isTag||input.id.startsWith("#")){nodes.push({key:`${input.id}-${depth}-${nodes.length}`,depth:depth+1,kind:"tag",label:shortId(input.id),detail:"Ingredient tag · any matching member",quantity:required});rawCount+=1;}else walk(input.id,required,depth+1);}
    seen.delete(id);
  };
  walk(target,quantity,0);
  return {nodes,recipeCount,rawCount,warnings:[...new Set(warnings)]};
}

function PageIntro({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:React.ReactNode}) {
  return <div className="page-intro"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}
function ItemGlyph({id,large=false}:{id:string;large?:boolean}) {
  const name=id.split(":").pop()??id;const letters=name.split("_").slice(0,2).map((part)=>part[0]?.toUpperCase()).join("");
  return <span className={`item-glyph ${large?"glyph-large":""}`}>{letters||"?"}</span>;
}
function DetailField({label,value}:{label:string;value:string}) {return <div><small>{label}</small><b>{value}</b></div>;}
function EmptyState({title,description}:{title:string;description:string}) {return <div className="empty-state"><Boxes size={25}/><b>{title}</b><p>{description}</p></div>;}
function displayName(item:KnowledgeItem) {return item.displayName?.replace(/^#/, "")??shortId(item.id);}
function shortId(id:string) {return id.replace(/^#/,"").split(":").pop()?.replaceAll("_"," ")??id;}
function downloadJson(value:unknown,filename:string) {const blob=new Blob([JSON.stringify(value,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download=filename;anchor.click();URL.revokeObjectURL(url);}
