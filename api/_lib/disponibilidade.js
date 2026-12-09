const okH = h => /^\d{2}:\d{2}$/.test(h || '');
export const toMin = h => +h.slice(0, 2) * 60 + +h.slice(3);
export const toH = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const nSlots = dur => Math.max(1, Math.ceil((Number(dur) || 30) / 30));

const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const CFG_PADRAO = {
  semanal: {
    0: { ativo: false, turnos: [] },
    1: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }, { ini: '14:00', fim: '18:00' }] },
    2: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }, { ini: '14:00', fim: '18:00' }] },
    3: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }, { ini: '14:00', fim: '18:00' }] },
    4: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }, { ini: '14:00', fim: '18:00' }] },
    5: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }, { ini: '14:00', fim: '18:00' }] },
    6: { ativo: true, turnos: [{ ini: '08:00', fim: '12:00' }] }
  },
  excecoes: []
};

export function normalizarCfgHorario(raw) {
  if (!raw || typeof raw !== 'object') return JSON.parse(JSON.stringify(CFG_PADRAO));
  if (raw.semanal && typeof raw.semanal === 'object') {
    const sem = {};
    for (let i = 0; i < 7; i++) {
      const d = raw.semanal[i] || raw.semanal[String(i)] || {};
      const turnos = Array.isArray(d.turnos)
        ? d.turnos
            .filter(t => t && okH(t.ini) && okH(t.fim) && toMin(t.fim) > toMin(t.ini))
            .map(t => ({ ini: t.ini, fim: t.fim }))
            .sort((a, b) => toMin(a.ini) - toMin(b.ini))
        : [];
      sem[i] = { ativo: !!d.ativo && turnos.length > 0, turnos };
    }
    const excs = Array.isArray(raw.excecoes)
      ? raw.excecoes
          .filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.data || ''))
          .map(e => ({
            data: e.data,
            motivo: String(e.motivo || '').trim(),
            ativo: !!e.ativo,
            turnos: Array.isArray(e.turnos)
              ? e.turnos
                  .filter(t => t && okH(t.ini) && okH(t.fim) && toMin(t.fim) > toMin(t.ini))
                  .map(t => ({ ini: t.ini, fim: t.fim }))
              : []
          }))
      : [];
    return { semanal: sem, excecoes: excs };
  }
  return JSON.parse(JSON.stringify(CFG_PADRAO));
}

export function turnosDoDia(dataISO, cfgHorario) {
  const cfg = normalizarCfgHorario(cfgHorario);
  const exc = cfg.excecoes.find(e => e.data === dataISO);
  if (exc) {
    return exc.ativo ? exc.turnos : [];
  }
  const dw = new Date(dataISO + 'T12:00:00').getDay();
  const diaCfg = cfg.semanal[dw];
  return diaCfg && diaCfg.ativo ? diaCfg.turnos : [];
}

export function calcularHorariosLivres({ dataISO, duracaoMinutos = 30, cfgHorario, agendamentosDoDia = [], agora = new Date() }) {
  const turnos = turnosDoDia(dataISO, cfgHorario);
  if (!turnos.length) return [];

  const slotsNecessarios = nSlots(duracaoMinutos);
  const durTotal = slotsNecessarios * 30;

  // Mapa de blocos de 30 minutos ocupados
  const ocupados = new Set();
  for (const ag of agendamentosDoDia) {
    if (!ag || ag.status === 'cancelado' || ag.presenca === 'nao') continue;
    if (!okH(ag.hora)) continue;
    const iniMin = toMin(ag.hora);
    const qtd = Number(ag.duracao_blocos || ag.slots) || nSlots(ag.dur || ag.duracao_minutos || 30);
    for (let i = 0; i < qtd; i++) {
      ocupados.add(toH(iniMin + i * 30));
    }
  }

  // Margem mínima de 30 min caso seja hoje (fuso Brasil -03:00)
  const brAgora = new Date(agora.getTime() - 3 * 3600 * 1000);
  const hojeISO = brAgora.toISOString().slice(0, 10);
  const minAgora = brAgora.getUTCHours() * 60 + brAgora.getUTCMinutes() + 30;

  const livres = [];
  for (const turno of turnos) {
    const tIni = toMin(turno.ini);
    const tFim = toMin(turno.fim);

    for (let m = tIni; m + durTotal <= tFim; m += 30) {
      if (dataISO === hojeISO && m < minAgora) continue;

      let livre = true;
      for (let i = 0; i < slotsNecessarios; i++) {
        if (ocupados.has(toH(m + i * 30))) {
          livre = false;
          break;
        }
      }
      if (livre) {
        const hh = toH(m);
        if (!livres.includes(hh)) livres.push(hh);
      }
    }
  }

  return livres;
}

export function formatarDataBR(dataISO) {
  const [ano, mes, dia] = dataISO.split('-');
  const dw = new Date(dataISO + 'T12:00:00').getDay();
  return `${DIAS_CURTOS[dw]}, ${dia}/${mes}`;
}

export function formatarDataCompletaBR(dataISO) {
  const [ano, mes, dia] = dataISO.split('-');
  return `${dia}/${mes}/${ano}`;
}
