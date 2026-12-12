// Контуры местности загружаются отдельно. Линии маршрута остаются поверх них
// в штатном векторном слое Leaflet, даже если на телефоне пропадёт связь.
export async function drawDetails(map, L) {
  const response = await fetch('./features.json', {priority: 'low'});
  if (!response.ok) throw new Error('Map features unavailable');
  const data = await response.json();
  if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Invalid map features');
  const colors = {
    water: '#d5d8dd', stream: '#c6cbd2', park: '#e5e7ea', building: '#c6cbd2',
    road: '#838892', path: '#a3a6ac', ferry: '#555b64', coast: '#8f949b',
  };
  map.createPane('backdrop').style.zIndex = '370';
  // Один холст вместо нескольких тысяч узлов SVG. Масштаб и сдвиг задаёт Leaflet.
  const renderer = L.canvas({pane: 'backdrop'});
  L.geoJSON(data, {
    pane: 'backdrop', renderer, interactive: false,
    style: ({properties: {kind}}) => ({
      color: colors[kind] ?? colors.road,
      weight: kind === 'road' ? 2 : 1,
      fillOpacity: .38,
      dashArray: kind === 'ferry' ? '5 5' : null,
    }),
  }).addTo(map);
}
