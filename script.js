let dashboardData = [];
let scheduleData = [];
let charts = {};


Papa.parse("data.csv", {
  download: true,
  header: true,
  skipEmptyLines: true,
  complete: (res) => {
    dashboardData = res.data.filter(r => r.Model);
    console.log("Parsed dashboard data:", dashboardData);
    Papa.parse("schedule.csv", {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: (res2) => {
        scheduleData = res2.data.filter(r => r.Model);
        loadWidgets();
        loadModelOptions();
      }
    });
  }
});


function loadWidgets() {
  const widgetsDiv = document.getElementById("widgets");
  const total = dashboardData.length;
  const onTrack = dashboardData.filter(d => Number(d.Trial_Pending) === 0).length;
  const pending = dashboardData.filter(d => Number(d.Hinkai_Pending) > 0).length;
  const delayed = dashboardData.filter(d => (d.Issues || "").toLowerCase().includes("delay")).length;
  const avgFE = (dashboardData.reduce((sum, d) => sum + Number(d.FE_Actual || 0), 0) / total).toFixed(1);

  widgetsDiv.innerHTML = `
    <div class="widget green">✅ On Track: ${onTrack}</div>
    <div class="widget yellow">🕒 Pending: ${pending}</div>
    <div class="widget red">🚨 Delays: ${delayed}</div>
    <div class="widget blue">⛽ Avg FE: ${avgFE} km/l</div>
  `;
}

function loadModelOptions() {
  const sel = document.getElementById("modelSelect");
  sel.innerHTML = "";
  dashboardData.forEach((r) => {
    const opt = document.createElement("option");
    opt.value = r.Model;
    opt.textContent = r.Model;
    sel.appendChild(opt);
  });
  sel.addEventListener("change", () => renderModel(sel.value));
  renderModel(dashboardData[0].Model);
}

function renderModel(model) {
  const data = dashboardData.find(d => d.Model === model);
  if (!data) return;

  document.getElementById("summaryText").textContent = data.Summary;
  document.getElementById("sopWidget").textContent = `SOP Year: ${data.SOP_Year || '-'}`;

  // KPI cards
  const kpiDiv = document.getElementById("kpis");
  kpiDiv.innerHTML = "";
  const keys = ["Cost","Weight","FE","CdA"];
  keys.forEach(k => {
    const div = document.createElement("div");
    div.className = "kpi";
    div.innerHTML = `<div>${k}</div><div class="value">${data[`${k}_Actual`]}</div><small>Target: ${data[`${k}_Target`]}</small>`;
    kpiDiv.appendChild(div);
  });

  // render Gantt from csv field
  const ganttSpec = data.Gantt || "";
  const ganttData = parseGanttField(ganttSpec);
  renderScheduleGantt(model);

  // charts
  drawChart("hinkaiChart","bar",["Completed","Pending"],[data.Hinkai_Completed,data.Hinkai_Pending],"Hinkai");
  drawChart("trialChart","doughnut",["Completed","Pending"],[data.Trial_Completed,data.Trial_Pending],"Trial");
  drawChart("sourcingChart","bar",["Completed","Pending"],[data.Sourcing_Completed,data.Sourcing_Pending],"Sourcing",true);
  drawChart("commonChart","polarArea",["Common","Unique"],[data.Common_Completed,data.Common_Pending],"Commonality");

  // issues
  const issuesList=document.getElementById("issues");
  issuesList.innerHTML="";
  const issues=data.Issues?.split(/[;,]/).map(i=>i.trim()).filter(Boolean)||[];
  if(issues.length===0) issuesList.innerHTML="<li>No current issues.</li>";
  else issues.forEach(i=>{
    const li=document.createElement("li");
    li.textContent=i;
    issuesList.appendChild(li);
  });
}

// parse the Gantt string into objects
function parseGanttField(field) {
  if (!field) return [];
  // tasks separated by ;
  return field.split(";").map(entry => {
    const parts = entry.split("~").map(s => s.trim());
    // name~start~duration~actualStart~actualDuration~planShape~actualShape
    return {
      name: parts[0] || "",
      start: Number(parts[1] || 0),
      duration: Number(parts[2] || 0),
      actualStart: Number(parts[3] || 0),
      actualDuration: Number(parts[4] || 0),
      planShape: parts[5] || "triangle",
      actualShape: parts[6] || "circle"
    };
  });
}

// render schedule gantt (months header Apr..Nov 2025)
function renderScheduleGantt(model) {
  const container = document.getElementById("scheduleGantt");
  container.innerHTML = "";

  const months = ["Apr 2025","May 2025","Jun 2025","Jul 2025","Aug 2025","Sep 2025","Oct 2025","Nov 2025"];
  const total = months.length;

  const modelTasks = scheduleData.filter(r => r.Model === model);
  if (!modelTasks.length) return;

  // header
  const header = document.createElement("div");
  header.className = "gantt-header";
  months.forEach(m => {
    const d = document.createElement("div");
    d.textContent = m;
    header.appendChild(d);
  });
  container.appendChild(header);

  // tasks
  modelTasks.forEach(task => {
    const row = document.createElement("div");
    row.className = "task-row";
    const name = document.createElement("div");
    name.className = "task-name";
    name.textContent = task.Task;
    row.appendChild(name);

    const plan = document.createElement("div");
    plan.className = "bar plan";
    plan.style.left = (task.Start / total * 100) + "%";
    plan.style.width = (task.Duration / total * 100) + "%";

    const actual = document.createElement("div");
    actual.className = "bar actual";
    actual.style.left = (task.ActualStart / total * 100) + "%";
    actual.style.width = (task.ActualDuration / total * 100) + "%";

    const planM = document.createElement("div");
    planM.className = `milestone shape-${task.PlanShape}`;
    planM.style.left = ((+task.Start + +task.Duration) / total * 100) + "%";

    const actM = document.createElement("div");
    actM.className = `milestone shape-${task.ActualShape}`;
    actM.style.left = ((+task.ActualStart + +task.ActualDuration) / total * 100) + "%";

    row.appendChild(plan);
    row.appendChild(actual);
    row.appendChild(planM);
    row.appendChild(actM);
    container.appendChild(row);
  });
}


// small chart helper
function drawChart(id,type,labels,values,title,horizontal=false){
  if (charts[id]) charts[id].destroy();
  const ctx = document.getElementById(id);
  charts[id] = new Chart(ctx, {
    type,
    data:{
      labels,
      datasets:[{
        label: title,
        data: values.map(v => Number(v) || 0),
        backgroundColor: ["#3b82f6","#f87171"],
        borderWidth:1
      }]
    },
    options:{
      indexAxis: horizontal ? 'y' : 'x',
      plugins: { title: { display: true, text: title, font: { size: 14 } }, legend: { position: 'bottom' } },
      scales: type === 'bar' ? { y: { beginAtZero: true } } : {}
    }
  });
}
