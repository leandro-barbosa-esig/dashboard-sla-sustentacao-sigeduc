// URL da API no Google Apps Script
const URL_APPS_SCRIPT = "https://script.google.com/macros/s/AKfycbxa_3NRFlU7IZnqvbPLqo8pnD5VBydFacAUWPMp6ppp0epGkiWfmNyvtxPVZ2jQZkRr/exec";

Chart.defaults.color = '#8c9bab';
Chart.defaults.borderColor = '#2c333a';

let globalJiraData = null; 

window.onload = function() {
  const hoje = new Date();
  const seteDiasAtras = new Date();
  seteDiasAtras.setDate(hoje.getDate() - 7);
  
  document.getElementById('date-end').value = hoje.toISOString().split('T')[0];
  document.getElementById('date-start').value = seteDiasAtras.toISOString().split('T')[0];

  fetchJiraData();
};

async function fetchJiraData() {
  try {
    const response = await fetch(URL_APPS_SCRIPT);
    if (!response.ok) throw new Error("Erro na rede ao buscar dados.");
    
    const data = await response.json();
    processData(data);
  } catch (error) {
    console.error("Erro:", error);
    document.getElementById('loader').innerHTML = "<b style='color:var(--danger)'>Erro ao comunicar com a API do Apps Script.</b>";
  }
}

function calculateSLA(createdISO, finishedMs) {
  let date = new Date(createdISO);
  const end = new Date(finishedMs);
  let hours = 0;
  while (date < end) {
    date.setHours(date.getHours() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) hours++;
  }
  return hours <= 48;
}

function processData(data) {
  if (!data || data.error) {
    document.getElementById('loader').innerHTML = "<b style='color:var(--danger)'>Erro ao buscar dados do Jira.</b>";
    return;
  }
  
  globalJiraData = data.issuesData.issues; 

  const now = new Date();
  let ok = 0, late = 0;
  const tasks = [];

  globalJiraData.forEach(issue => {
    if (issue.statusId !== "10102") return;
    const created = issue.extraFields.find(f => f.id === "created");
    if (!created) return;

    const dateCreated = new Date(created.text);
    
    if (dateCreated.getMonth() === now.getMonth() && dateCreated.getFullYear() === now.getFullYear()) {
      const inSla = calculateSLA(created.text, issue.timeInColumn.enteredStatus);
      inSla ? ok++ : late++;
      tasks.push({ key: issue.key, summary: issue.summary, inSla });
    }
  });

  renderMainDashboard(ok, late, tasks);
  renderHistoricalChart();
}

function renderMainDashboard(ok, late, tasks) {
  const total = ok + late;
  const percent = total > 0 ? ((ok / total) * 100).toFixed(1) : 0;

  const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  document.getElementById('month-name').textContent = meses[new Date().getMonth()];

  document.getElementById('loader').style.display = 'none';
  document.getElementById('main-content').style.display = 'block';
  
  document.getElementById('total-val').textContent = total;
  document.getElementById('ok-val').textContent = ok;
  document.getElementById('late-val').textContent = late;

  const valEl = document.getElementById('sla-value');
  const barEl = document.getElementById('progress-bar');
  valEl.textContent = percent + "%";
  
  let color = '#f87462';
  if(percent >= 80) color = '#4bce97';
  else if(percent >= 50) color = '#f5cd47';
  
  valEl.style.color = color;
  barEl.style.backgroundColor = color;
  setTimeout(() => barEl.style.width = percent + "%", 100);

  document.getElementById('stats-detail').innerHTML = `<b style="color:#fff">${ok}</b> tarefas entregues no prazo de 48h úteis.`;

  new Chart(document.getElementById('slaChart'), {
    type: 'doughnut',
    data: { labels: ['No Prazo', 'Fora'], datasets: [{ data: [ok, late], backgroundColor: ['#4bce97', '#f87462'], borderWidth: 0 }] },
    options: { cutout: '80%', plugins: { legend: { display: false } }, maintainAspectRatio: false }
  });

  const list = document.getElementById('task-list');
  tasks.sort((a,b) => a.inSla - b.inSla).forEach(t => {
    list.innerHTML += `<tr>
      <td><b><a href="https://jira.esig.com.br/browse/${t.key}" target="_blank" class="jira-link">${t.key}</a></b></td>
      <td>${t.summary}</td>
      <td style="text-align:center"><span class="badge ${t.inSla ? 'badge-green' : 'badge-red'}">${t.inSla ? 'NO PRAZO' : 'ATRASADO'}</span></td>
    </tr>`;
  });
}

function calculateCustomPeriod() {
  if (!globalJiraData) return;

  const startInput = document.getElementById('date-start').value;
  const endInput = document.getElementById('date-end').value;
  
  if(!startInput || !endInput) {
    alert("Por favor, selecione as datas de início e fim.");
    return;
  }

  const start = new Date(startInput);
  start.setHours(0,0,0);
  const end = new Date(endInput);
  end.setHours(23,59,59);

  let customOk = 0, customLate = 0;

  globalJiraData.forEach(issue => {
    if (issue.statusId !== "10102") return;
    const created = issue.extraFields.find(f => f.id === "created");
    if (!created) return;

    const dateCreated = new Date(created.text);
    
    if (dateCreated >= start && dateCreated <= end) {
      const inSla = calculateSLA(created.text, issue.timeInColumn.enteredStatus);
      inSla ? customOk++ : customLate++;
    }
  });

  const total = customOk + customLate;
  const percent = total > 0 ? ((customOk / total) * 100).toFixed(1) : 0;

  document.getElementById('custom-result-area').style.display = 'flex';
  
  const percentEl = document.getElementById('custom-percent');
  percentEl.textContent = percent + "%";
  
  if(percent >= 80) percentEl.style.color = '#4bce97';
  else if(percent >= 50) percentEl.style.color = '#f5cd47';
  else percentEl.style.color = '#f87462';

  document.getElementById('custom-summary').textContent = `${total} tarefas analisadas neste período`;
  document.getElementById('custom-ok').textContent = `${customOk} no prazo`;
  document.getElementById('custom-late').textContent = `${customLate} fora do prazo`;
}

function renderHistoricalChart() {
  if (!globalJiraData) return;

  const labels = [];
  const slaData = [];
  const now = new Date();
  
  const mesesCurto = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  for (let i = 3; i >= 0; i--) {
    const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const targetMonth = targetDate.getMonth();
    const targetYear = targetDate.getFullYear();
    
    labels.push(`${mesesCurto[targetMonth]}/${targetYear.toString().substring(2)}`); 

    let ok = 0, late = 0;

    globalJiraData.forEach(issue => {
      if (issue.statusId !== "10102") return;
      const created = issue.extraFields.find(f => f.id === "created");
      if (!created) return;

      const dateCreated = new Date(created.text);
      if (dateCreated.getMonth() === targetMonth && dateCreated.getFullYear() === targetYear) {
         const inSla = calculateSLA(created.text, issue.timeInColumn.enteredStatus);
         inSla ? ok++ : late++;
      }
    });

    const total = ok + late;
    const percent = total > 0 ? ((ok / total) * 100).toFixed(1) : 0;
    slaData.push(percent);
  }

  const ctx = document.getElementById('historyChart').getContext('2d');

  const backgroundColors = slaData.map(val => {
    if (val >= 80) return '#4bce97'; 
    if (val >= 50) return '#f5cd47'; 
    return '#f87462'; 
  });

  new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: '% de SLA no Prazo',
        data: slaData,
        backgroundColor: backgroundColors, 
        borderRadius: 4, 
        barPercentage: 0.6 
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { grid: { display: false } },
        y: {
          beginAtZero: true,
          max: 100, 
          ticks: { callback: function(value) { return value + "%" } }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: function(context) { return `SLA: ${context.parsed.y}%`; } }
        }
      }
    }
  });
}