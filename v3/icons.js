const paths = {
  home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  list: 'M3 6l1.5 1.5L7 4M10 6h11M3 13l1.5 1.5L7 11M10 13h11M4 20h1m5 0h11',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  book: 'M6 3h13v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M3 18q0-3 3-3h13M8 7h7M8 10h4',
  mic: 'M8 6a4 4 0 0 1 8 0v5a4 4 0 1 1-8 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
  pin: 'M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12ZM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'm15 6-6 6 6 6',
  keyboard:
    'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6',
  settings:
    'M3 6h9m5 0h4M3 12h4m5 0h9M3 18h10m5 0h3M12 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M7 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M13 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
  inbox: 'M2 14l4-10h12l4 10v6H2zM2 14h6l2 3h4l2-3h6',
  wave: 'M3 10v4m4-8v12m5-16v20m5-15v10m4-7v4',
  circle: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
  done: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M7 12l3 3 7-7',
  plus: 'M12 4v16M4 12h16',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 15h3',
  download: 'M4 16v5h16v-5M12 3v13m-5-5 5 5 5-5',
  file: 'M5 2h10l4 4v16H5zM9 10h6M9 14h6M9 18h3',
}
export const icon = (id) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[id] + '"/></svg>'
