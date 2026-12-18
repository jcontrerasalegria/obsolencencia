'use strict';
// Definición de campos de la tabla tb_resumen (hoja obs_resumen).
// header = cabecera exacta en el Excel; key = columna en la BD.
// Solo se editan cabeceras que empiezan por minúscula; hostname es la clave estable.
// combo = categoría de combo box gestionada por el admin.
const FIELDS = [
  { key: 'hostname', header: 'c_imagen', label: 'Hostname', group: 'id' },
  { key: 'so', header: 'c_SO', label: 'S.O', group: 'id' },
  { key: 'ver_so', header: 'c_ver_SO', label: 'Versión S.O', group: 'id' },
  { key: 'funcionalidad', header: 'c_funcionalidad', label: 'Funcionalidad', group: 'id' },
  { key: 'description', header: 'a_description', label: 'Descripción', group: 'id' },
  { key: 'status', header: 'c_status', label: 'Estado', group: 'id', choices: ['OPERATING', 'BUILD', 'SUNSET'] },

  { key: 'situacion', header: 'Situación', label: 'Situación', group: 'gestion', combo: 'situacion' },
  { key: 'responsable', header: 'Responsable', label: 'Responsable', group: 'gestion', combo: 'responsable' },
  { key: 'seccion_resp', header: 'Sección resp.', label: 'Sección resp.', group: 'gestion', combo: 'seccion_resp' },
  { key: 'iniciativa', header: 'Iniciativa', label: 'Iniciativa', group: 'gestion', combo: 'iniciativa' },
  { key: 'fecha', header: 'Fecha', label: 'Fecha', group: 'gestion', type: 'date' },
  { key: 'su', header: 'SU', label: 'SU', group: 'gestion' },
  { key: 'sr', header: 'SR', label: 'SR', group: 'gestion' },
  { key: 'my_description', header: 'my_description', label: 'Descripción propia', group: 'gestion' },
  { key: 'notas', header: 'Notas', label: 'Notas', group: 'gestion', type: 'textarea' },

  { key: 'classdesc', header: 'classdesc', label: 'Clase', group: 'cmdb' },
  { key: 'managedby', header: 'c_itdcimanagedby', label: 'Gestionado por', group: 'cmdb' },
  { key: 'entorno', header: 'c_entorno', label: 'Entorno', group: 'cmdb' },
  { key: 'customer', header: 'c_customer', label: 'Cliente', group: 'cmdb' },
  { key: 'type', header: 'c_type', label: 'Tipo', group: 'cmdb' },
  { key: 'computer_type', header: 'c_computer_type', label: 'Tipo equipo', group: 'cmdb' },
  { key: 'cluster', header: 'c_cluster', label: 'Cluster', group: 'cmdb' },
  { key: 'dmz', header: 'c_DMZ', label: 'DMZ', group: 'cmdb' },
  { key: 'consumos', header: 'c_consumos', label: 'Consumos', group: 'cmdb' },
  { key: 'fec_baja_consumo', header: 'c_fec_baja_consumo', label: 'Fecha baja consumo', group: 'cmdb' },
  { key: 'ad', header: 'AD', label: 'AD', group: 'cmdb' },

  { key: 'avg_p', header: 'Avg.p', label: 'CPU media %', group: 'tec', type: 'num' },
  { key: 'avg_m', header: 'Avg.m', label: 'Memoria media %', group: 'tec', type: 'num' },
  { key: 'cdw', header: 'Cdw', label: 'Crowdstrike', group: 'tec', type: 'flag' },
  { key: 'deep', header: 'DEEP', label: 'Deep Security', group: 'tec', type: 'flag' },
  { key: 'sep', header: 'SEP', label: 'SEP', group: 'tec' },
  { key: 'dynatrace', header: 'Dynatrace', label: 'Dynatrace', group: 'tec', type: 'flag' },
  { key: 'linux_kd', header: 'lst_linux_kd', label: 'Lista Linux KD', group: 'tec', type: 'flag' },
  { key: 'obsoleto', header: 'Obsoleto', label: 'Obsoleto', group: 'tec', type: 'flag' },
  { key: 'ctlNotes', header: 'ctlNotes', label: 'ctlNotes', group: 'cmdb' },
  { key: 'fila_visible', header: 'fila_visible', label: 'fila_visible', group: 'cmdb' },
  { key: 'tmp_cruce', header: 'tmp_cruce', label: 'tmp_cruce', group: 'cmdb' },
];

for (const field of FIELDS) field.editable = field.key !== 'hostname' && /^[a-záéíóúñ]/u.test(field.header);

const GROUPS = {
  id: 'Identificación',
  gestion: 'Gestión de la obsolescencia',
  cmdb: 'Datos CMDB',
  tec: 'Rendimiento y agentes',
};

const COMBO_CATEGORIES = {
  situacion: 'Situación',
  responsable: 'Responsable',
  seccion_resp: 'Sección responsable',
  iniciativa: 'Iniciativa',
  so_cuadro: 'S.O en cuadro de mando',
};

// Valores iniciales (tomados de obs_análisis)
const COMBO_SEED = {
  situacion: ['Excepcionada', 'Candidato Kyndryl', 'Con proyecto', 'En estudio', 'Mantener', 'Pdte. planificar',
    'Iruederra', 'Proceso decom.', 'CMDB sin act.', 'Cloudera', 'SUNSET'],
  so_cuadro: ['WS 2000', 'WS 2003', 'WS 2008', 'WS 2012', 'WS 2016', 'WS 2019', 'WS 2022', 'CENTOS', 'RHL'],
};

module.exports = { FIELDS, GROUPS, COMBO_CATEGORIES, COMBO_SEED };
