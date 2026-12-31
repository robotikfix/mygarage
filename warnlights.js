/* MotaMi by Robotik — Dashboard warning lights (v4.4)
   A random warning light pops up when the app is opened — drivers 3 times a day (morning, afternoon, evening),
   vehicle owners once a day — and closes by itself after 20 seconds,
   with its meaning in English and Nigerian Pidgin and what to do. Never the same sign twice until all have been shown.
   Full guide: tile "Warning Lights". Icons: open-source Material Design Icons (Apache 2.0) plus a few own drawings. */
const MGW = (() => {
  // colour: red = stop now, amber = check soon, green/blue = information
  const C = { red: '#e11d2e', amber: '#f59e0b', green: '#16a34a', blue: '#2563eb' };
  const S_ = 'fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
  const I = {
    engine: `<path ${S_} d="M14 26h6l3-5h12l3 5h5v6h4v-4h3v14h-3v-4h-4v8H23l-5-5h-4z"/><path ${S_} d="M8 30v10M8 35h6"/>`,
    oil: `<path ${S_} d="M8 30l8-4h16l4 4 16-6-12 14H16l-8-4z"/><path ${S_} d="M20 26v-5h8M24 21v5"/><path fill="currentColor" d="M54 34c0 2-1.5 3.5-3 3.5S48 36 48 34s3-6 3-6 3 4 3 6z"/>`,
    temp: `<path ${S_} d="M32 10v24"/><circle ${S_} cx="32" cy="40" r="5"/><path ${S_} d="M32 16h7M32 22h7M32 28h7"/><path ${S_} d="M10 50c4-3 7 3 11 0s7 3 11 0 7 3 11 0 7 3 11 0"/>`,
    battery: `<rect ${S_} x="10" y="22" width="44" height="26" rx="3"/><path ${S_} d="M18 22v-5h7v5M39 22v-5h7v5M18 35h8M22 31v8M38 35h8"/>`,
    brake: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M14 18a22 22 0 0 0 0 28M50 18a22 22 0 0 1 0 28M32 25v9"/><circle fill="currentColor" cx="32" cy="39" r="2"/>`,
    abs: `<circle ${S_} cx="32" cy="32" r="15"/><path ${S_} d="M12 18a22 22 0 0 0 0 28M52 18a22 22 0 0 1 0 28"/><text x="32" y="37" font-size="12" font-weight="800" text-anchor="middle" fill="currentColor" font-family="Arial">ABS</text>`,
    airbag: `<circle fill="currentColor" cx="22" cy="14" r="5"/><path ${S_} d="M22 21l-4 14h12l6 12M18 35l-2 12"/><circle ${S_} cx="42" cy="30" r="9"/><path ${S_} d="M12 26l6 4"/>`,
    tyre: `<path ${S_} d="M16 44c-6-5-8-16-3-24 2-4 3-6 3-8h32c0 2 1 4 3 8 5 8 3 19-3 24"/><path ${S_} d="M12 50h40M32 22v12"/><circle fill="currentColor" cx="32" cy="40" r="2"/>`,
    esp: `<path ${S_} d="M14 30l5-9h26l5 9v8H14z"/><circle ${S_} cx="21" cy="40" r="2"/><circle ${S_} cx="43" cy="40" r="2"/><path ${S_} d="M14 50c3-4 6 4 9 0M28 50c3-4 6 4 9 0M42 50c3-4 6 4 9 0"/>`,
    steer: `<circle ${S_} cx="30" cy="32" r="15"/><circle ${S_} cx="30" cy="32" r="4"/><path ${S_} d="M15 32h11M34 32h11M30 36v11"/><path ${S_} d="M52 22v12"/><circle fill="currentColor" cx="52" cy="40" r="2"/>`,
    fuel: `<path ${S_} d="M14 50V16h22v34M10 50h30M18 22h14v8H18zM36 26l8 6v12a3 3 0 0 0 6 0V24l-6-6"/>`,
    belt: `<circle fill="currentColor" cx="30" cy="12" r="5"/><path ${S_} d="M30 19v14l-6 14M30 33l8 14M22 22l18 18"/><path ${S_} d="M20 44h20"/>`,
    door: `<path ${S_} d="M24 8h16a6 6 0 0 1 6 6v36a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6z"/><path ${S_} d="M18 26l-10 6M46 26l10 6M22 18h20M22 46h20"/>`,
    bonnet: `<path ${S_} d="M10 42l6-12h32l6 12v6H10z"/><path ${S_} d="M16 30l10-14h18"/><circle ${S_} cx="18" cy="48" r="3"/><circle ${S_} cx="46" cy="48" r="3"/>`,
    boot: `<path ${S_} d="M10 42l6-12h32l6 12v6H10z"/><path ${S_} d="M48 30l-6-14H30"/><circle ${S_} cx="18" cy="48" r="3"/><circle ${S_} cx="46" cy="48" r="3"/>`,
    glow: `<path ${S_} d="M12 32c4-6 8 6 12 0s8 6 12 0 8 6 12 0 8 6 12 0"/><path ${S_} d="M10 20h44M10 44h44"/>`,
    dpf: `<rect ${S_} x="12" y="18" width="40" height="28" rx="6"/><path fill="currentColor" d="M20 26h3v3h-3zM28 30h3v3h-3zM36 25h3v3h-3zM24 36h3v3h-3zM40 35h3v3h-3z"/><path ${S_} d="M8 32h4M52 32h4"/>`,
    coolant: `<path ${S_} d="M20 14h24l-2 6v22a10 10 0 0 1-20 0V20z"/><path ${S_} d="M22 34h20"/><path ${S_} d="M10 52c4-3 7 3 11 0s7 3 11 0 7 3 11 0 7 3 11 0"/>`,
    washer: `<path ${S_} d="M10 44c10-14 34-14 44 0z"/><path ${S_} d="M32 30V18M24 22l8-6 8 6"/><path ${S_} d="M18 26l-4-6M46 26l4-6"/>`,
    pads: `<circle ${S_} cx="32" cy="32" r="12"/><path ${S_} d="M12 18a22 22 0 0 0 0 28M52 18a22 22 0 0 1 0 28"/><path ${S_} stroke-dasharray="3 4" d="M8 12a30 30 0 0 0 0 40M56 12a30 30 0 0 1 0 40"/>`,
    gear: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M32 12v6M32 46v6M12 32h6M46 32h6M18 18l4 4M42 42l4 4M18 46l4-4M42 22l4-4"/><path ${S_} d="M29 28v8M35 28v8M29 32h6"/>`,
    key: `<path ${S_} d="M8 30l6-8h36l6 8v8H8z"/><circle ${S_} cx="40" cy="44" r="6"/><path ${S_} d="M34 44H20v4M24 44v4"/>`,
    service: `<path ${S_} d="M40 12a10 10 0 0 0-10 14L12 44a4 4 0 0 0 6 6l18-18a10 10 0 0 0 14-10l-6 6-6-2-2-6z"/>`,
    water: `<path ${S_} d="M18 16h22v34H18zM40 22l6 4v18"/><path fill="currentColor" d="M29 30c0 3-2 5-4 5s-4-2-4-5 4-8 4-8 4 5 4 8z"/>`,
    highbeam: `<path ${S_} d="M30 16c-10 0-14 7-14 16s4 16 14 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M40 20h14M40 28h14M40 36h14M40 44h14"/>`,
    lowbeam: `<path ${S_} d="M30 16c-10 0-14 7-14 16s4 16 14 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M40 22l12 4M40 30l12 4M40 38l12 4M40 46l12 4"/>`,
    fog: `<path ${S_} d="M26 16c-8 0-12 7-12 16s4 16 12 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M36 22h14M36 32h14M36 42h14"/><path ${S_} d="M40 16c3 5 3 27 0 32"/>`,
    indicator: `<path fill="currentColor" d="M6 32l14-12v7h8v10h-8v7zM58 32L44 20v7h-8v10h8v7z"/>`,
    cruise: `<path ${S_} d="M14 42a20 20 0 1 1 36 0"/><path ${S_} d="M32 38l9-12"/><circle fill="currentColor" cx="32" cy="38" r="3"/>`,
    lock: `<path ${S_} d="M12 34l6-10h28l6 10v10H12z"/><rect ${S_} x="34" y="10" width="16" height="12" rx="2"/><path ${S_} d="M37 10V7a5 5 0 0 1 10 0v3"/>`,
    handbrake: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M14 18a22 22 0 0 0 0 28M50 18a22 22 0 0 1 0 28"/><text x="32" y="38" font-size="16" font-weight="800" text-anchor="middle" fill="currentColor" font-family="Arial">P</text>`,
  };
  // Open-source icons: Material Design Icons by Pictogrammers (Apache License 2.0, free for commercial use) — see icons/LICENSE-MaterialDesignIcons.txt.
  // Only signs with no open-source icon (bonnet, boot, glow plug, DPF, water in fuel, indicators) use our own simple drawings below.
  const MDI = {
    engine: 'M8,10H16V18H11L9,16H7V11M7,4V6H10V8H7L5,10V13H3V10H1V18H3V15H5V18H8L10,20H18V16H20V19H23V9H20V12H18V8H12V6H15V4H7Z',
    oil: 'M22,12.5C22,12.5 24,14.67 24,16A2,2 0 0,1 22,18A2,2 0 0,1 20,16C20,14.67 22,12.5 22,12.5M6,6H10A1,1 0 0,1 11,7A1,1 0 0,1 10,8H9V10H11C11.74,10 12.39,10.4 12.73,11L19.24,7.24L22.5,9.13C23,9.4 23.14,10 22.87,10.5C22.59,10.97 22,11.14 21.5,10.86L19.4,9.65L15.75,15.97C15.41,16.58 14.75,17 14,17H5A2,2 0 0,1 3,15V12A2,2 0 0,1 5,10H7V8H6A1,1 0 0,1 5,7A1,1 0 0,1 6,6M5,12V15H14L16.06,11.43L12.6,13.43L11.69,12H5M0.38,9.21L2.09,7.5C2.5,7.11 3.11,7.11 3.5,7.5C3.89,7.89 3.89,8.5 3.5,8.91L1.79,10.62C1.4,11 0.77,11 0.38,10.62C0,10.23 0,9.6 0.38,9.21Z',
    temp: 'M11.5,1A1.5,1.5 0 0,0 10,2.5V14.5C9.37,14.97 9,15.71 9,16.5A2.5,2.5 0 0,0 11.5,19A2.5,2.5 0 0,0 14,16.5C14,15.71 13.63,15 13,14.5V13H17V11H13V9H17V7H13V5H17V3H13V2.5A1.5,1.5 0 0,0 11.5,1M0,15V17C0.67,17 0.79,17.21 1.29,17.71C1.79,18.21 2.67,19 4,19C5.33,19 6.21,18.21 6.71,17.71C6.82,17.59 6.91,17.5 7,17.41V15.16C6.21,15.42 5.65,15.93 5.29,16.29C4.79,16.79 4.67,17 4,17C3.33,17 3.21,16.79 2.71,16.29C2.21,15.79 1.33,15 0,15M16,15V17C16.67,17 16.79,17.21 17.29,17.71C17.79,18.21 18.67,19 20,19C21.33,19 22.21,18.21 22.71,17.71C23.21,17.21 23.33,17 24,17V15C22.67,15 21.79,15.79 21.29,16.29C20.79,16.79 20.67,17 20,17C19.33,17 19.21,16.79 18.71,16.29C18.21,15.79 17.33,15 16,15M8,20C6.67,20 5.79,20.79 5.29,21.29C4.79,21.79 4.67,22 4,22C3.33,22 3.21,21.79 2.71,21.29C2.35,20.93 1.79,20.42 1,20.16V22.41C1.09,22.5 1.18,22.59 1.29,22.71C1.79,23.21 2.67,24 4,24C5.33,24 6.21,23.21 6.71,22.71C7.21,22.21 7.33,22 8,22C8.67,22 8.79,22.21 9.29,22.71C9.73,23.14 10.44,23.8 11.5,23.96C11.66,24 11.83,24 12,24C13.33,24 14.21,23.21 14.71,22.71C15.21,22.21 15.33,22 16,22C16.67,22 16.79,22.21 17.29,22.71C17.79,23.21 18.67,24 20,24C21.33,24 22.21,23.21 22.71,22.71C22.82,22.59 22.91,22.5 23,22.41V20.16C22.21,20.42 21.65,20.93 21.29,21.29C20.79,21.79 20.67,22 20,22C19.33,22 19.21,21.79 18.71,21.29C18.21,20.79 17.33,20 16,20C14.67,20 13.79,20.79 13.29,21.29C12.79,21.79 12.67,22 12,22C11.78,22 11.63,21.97 11.5,21.92C11.22,21.82 11.05,21.63 10.71,21.29C10.21,20.79 9.33,20 8,20Z',
    battery: 'M4,3V6H1V20H23V6H20V3H14V6H10V3H4M3,8H21V18H3V8M15,10V12H13V14H15V16H17V14H19V12H17V10H15M5,12V14H11V12H5Z',
    brake: 'M11,15H13V17H11V15M11,7H13V13H11V7M12,3A9,9 0 0,0 3,12A9,9 0 0,0 12,21A9,9 0 0,0 21,12A9,9 0 0,0 12,3M12,19C8.14,19 5,15.86 5,12C5,8.14 8.14,5 12,5C15.86,5 19,8.14 19,12C19,15.86 15.86,19 12,19M20.5,20.5C22.66,18.31 24,15.31 24,12C24,8.69 22.66,5.69 20.5,3.5L19.42,4.58C21.32,6.5 22.5,9.11 22.5,12C22.5,14.9 21.32,17.5 19.42,19.42L20.5,20.5M4.58,19.42C2.68,17.5 1.5,14.9 1.5,12C1.5,9.11 2.68,6.5 4.58,4.58L3.5,3.5C1.34,5.69 0,8.69 0,12C0,15.31 1.34,18.31 3.5,20.5L4.58,19.42Z',
    handbrake: 'M12,3C7,3 3,7 3,12C3,17 7,21 12,21C17,21 21,17 21,12C21,7 17,3 12,3M12,19C8.1,19 5,15.9 5,12C5,8.1 8.1,5 12,5C15.9,5 19,8.1 19,12C19,15.9 15.9,19 12,19M20.5,20.5C22.7,18.3 24,15.3 24,12C24,8.7 22.7,5.7 20.5,3.5L19.4,4.6C21.3,6.5 22.5,9.1 22.5,12C22.5,14.9 21.3,17.5 19.4,19.4L20.5,20.5M4.6,19.4C2.7,17.5 1.5,14.9 1.5,12C1.5,9.1 2.7,6.5 4.6,4.6L3.5,3.5C1.3,5.7 0,8.7 0,12C0,15.3 1.3,18.3 3.5,20.5L4.6,19.4M9.5,7V17H11.5V13H13.5A2,2 0 0,0 15.5,11V9A2,2 0 0,0 13.5,7H9.5M11.5,9H13.5V11H11.5V9Z',
    abs: 'M24,12C24,15.31 22.66,18.31 20.5,20.5L19.42,19.42C21.32,17.5 22.5,14.9 22.5,12C22.5,9.11 21.32,6.5 19.42,4.58L20.5,3.5C22.66,5.69 24,8.69 24,12M20,9.6V8H16.8C15.92,8 15.2,8.72 15.2,9.6V11.2A1.6,1.6 0 0,0 16.8,12.8H18.4V14.4H15.2V16H18.4C19.28,16 20,15.28 20,14.4V12.8A1.6,1.6 0 0,0 18.4,11.2H16.8V9.6H20M8.42,6C9.47,5.37 10.69,5 12,5C13.31,5 14.53,5.37 15.58,6H18.69C17.05,4.16 14.66,3 12,3C9.34,3 6.95,4.16 5.31,6H8.42M13.2,12C13.84,12 14.4,12.56 14.4,13.2V14.4A1.6,1.6 0 0,1 12.8,16H9.6V8H12.8A1.6,1.6 0 0,1 14.4,9.6V10.8C14.4,11.44 13.84,12 13.2,12M12.8,12.8H11.2V14.4H12.8V12.8M12.8,9.6H11.2V11.2H12.8V9.6M4.58,4.58L3.5,3.5C1.34,5.69 0,8.69 0,12C0,15.31 1.34,18.31 3.5,20.5L4.58,19.42C2.68,17.5 1.5,14.9 1.5,12C1.5,9.11 2.68,6.5 4.58,4.58M7.2,16V12.8H5.6V16H4V9.6A1.6,1.6 0 0,1 5.6,8H7.2C8.08,8 8.8,8.72 8.8,9.6V16H7.2M7.2,11.2V9.6H5.6V11.2H7.2M15.58,18C14.53,18.63 13.31,19 12,19C10.69,19 9.47,18.63 8.42,18H5.31C6.95,19.84 9.34,21 12,21C14.66,21 17.05,19.84 18.69,18H15.58Z',
    airbag: 'M14,8A5,5 0 0,1 9,13A5,5 0 0,1 4,8A5,5 0 0,1 9,3A5,5 0 0,1 14,8M10.46,15.55L13,18.03L11,18.05L7.5,21.58L6,20.09L10.46,15.55M17,2C18.08,2 19,2.88 19,4C19,5.08 18.12,6 17,6C15.92,6 15,5.12 15,4C15,2.92 15.89,2 17,2M14.41,15H11.59L17.29,20.71L18.71,19.29L14.41,15M15.12,14.29L19.41,18.59L19.63,18.8C19.86,18.42 20,18 20,17.5V9.5A2.5,2.5 0 0,0 17.5,7A2.5,2.5 0 0,0 15,9.5V14.17L15.12,14.29Z',
    tyre: 'M11,13H13V15H11V13M11,5H13V11H11V5M17,4.76C18.86,6.19 20,8.61 20,11C20,14 18.33,16.64 15.86,18H8.14C5.67,16.64 4,14 4,11C4,8.61 5.09,6.17 7,4.76V2H5V3.86C3.15,5.68 2,8.2 2,11C2,13.8 3.15,16.32 5,18.14V22H7V20H9V22H11V20H13V22H15V20H17V22H19V18.14C20.85,16.32 22,13.8 22,11C22,8.2 20.85,5.68 19,3.86V2H17V4.76Z',
    esp: 'M5.31,6C6.95,4.16 9.34,3 12,3C14.66,3 17.05,4.16 18.69,6H15.58C14.53,5.37 13.31,5 12,5C10.69,5 9.47,5.37 8.42,6H5.31M14.4,9.6V8H11.2A1.6,1.6 0 0,0 9.6,9.6V11.2C9.6,12.08 10.32,12.8 11.2,12.8H12.8V14.4H9.6V16H12.8A1.6,1.6 0 0,0 14.4,14.4V12.8C14.4,11.92 13.68,11.2 12.8,11.2H11.2V9.6H14.4M18.4,8H15.2V16H16.8V12.8H18.4A1.6,1.6 0 0,0 20,11.2V9.6C20,8.72 19.28,8 18.4,8M18.4,11.2H16.8V9.6H18.4V11.2M8.8,9.6V8H4V16H8.8V14.4H5.6V12.8H8.8V11.2H5.6V9.6H8.8M15.58,18C14.53,18.63 13.31,19 12,19C10.69,19 9.47,18.63 8.42,18H5.31C6.95,19.84 9.34,21 12,21C14.66,21 17.05,19.84 18.69,18H15.58M20.5,3.5L19.42,4.58C21.32,6.5 22.5,9.11 22.5,12C22.5,14.9 21.32,17.5 19.42,19.42L20.5,20.5C22.66,18.31 24,15.31 24,12C24,8.69 22.66,5.69 20.5,3.5M4.58,4.58L3.5,3.5C1.34,5.69 0,8.69 0,12C0,15.31 1.34,18.31 3.5,20.5L4.58,19.42C2.68,17.5 1.5,14.9 1.5,12C1.5,9.11 2.68,6.5 4.58,4.58Z',
    steer: 'M13,19.92C14.8,19.7 16.35,18.95 17.65,17.65C18.95,16.35 19.7,14.8 19.92,13H16.92C16.7,14 16.24,14.84 15.54,15.54C14.84,16.24 14,16.7 13,16.92V19.92M10,8H14L17,11H19.92C19.67,9.05 18.79,7.38 17.27,6C15.76,4.66 14,4 12,4C10,4 8.24,4.66 6.73,6C5.21,7.38 4.33,9.05 4.08,11H7L10,8M11,19.92V16.92C10,16.7 9.16,16.24 8.46,15.54C7.76,14.84 7.3,14 7.08,13H4.08C4.3,14.77 5.05,16.3 6.35,17.6C7.65,18.9 9.2,19.67 11,19.92M12,2C14.75,2 17.1,3 19.05,4.95C21,6.9 22,9.25 22,12C22,14.75 21,17.1 19.05,19.05C17.1,21 14.75,22 12,22C9.25,22 6.9,21 4.95,19.05C3,17.1 2,14.75 2,12C2,9.25 3,6.9 4.95,4.95C6.9,3 9.25,2 12,2Z',
    fuel: 'M18,10A1,1 0 0,1 17,9A1,1 0 0,1 18,8A1,1 0 0,1 19,9A1,1 0 0,1 18,10M12,10H6V5H12M19.77,7.23L19.78,7.22L16.06,3.5L15,4.56L17.11,6.67C16.17,7 15.5,7.93 15.5,9A2.5,2.5 0 0,0 18,11.5C18.36,11.5 18.69,11.42 19,11.29V18.5A1,1 0 0,1 18,19.5A1,1 0 0,1 17,18.5V14C17,12.89 16.1,12 15,12H14V5C14,3.89 13.1,3 12,3H6C4.89,3 4,3.89 4,5V21H14V13.5H15.5V18.5A2.5,2.5 0 0,0 18,21A2.5,2.5 0 0,0 20.5,18.5V9C20.5,8.31 20.22,7.68 19.77,7.23Z',
    belt: 'M12,2C13.11,2 14,2.9 14,4C14,5.11 13.11,6 12,6A2,2 0 0,1 10,4A2,2 0 0,1 12,2M12.39,14.79C14.03,14.79 15.46,14.89 16.64,15.04C16.7,12.32 16.46,9.92 16,9C15.87,8.73 15.69,8.5 15.5,8.3L7.43,15.22C8.79,15 10.5,14.79 12.39,14.79M7.46,17C7.59,18.74 7.85,20.5 8.27,22H10.34C10.05,21.12 9.84,20.09 9.68,19C9.68,19 12,18.56 14.32,19C14.16,20.09 13.95,21.12 13.66,22H15.73C16.17,20.45 16.43,18.61 16.56,16.79C15.41,16.65 14,16.54 12.39,16.54C10.46,16.54 8.78,16.75 7.46,17M12,7C12,7 9,7 8,9C7.66,9.68 7.44,11.15 7.37,12.96L13.92,7.34C12.93,7 12,7 12,7M18.57,5.67L17.43,4.34L13.92,7.35C14.47,7.54 15.05,7.84 15.5,8.3L18.57,5.67M20.67,15.83C20.58,15.8 19.14,15.33 16.64,15.04C16.63,15.61 16.6,16.2 16.56,16.79C18.81,17.07 20.1,17.5 20.12,17.5L20.67,15.83M7.37,12.96L3.43,16.34L4.32,17.82C4.34,17.81 5.5,17.36 7.46,17C7.35,15.59 7.32,14.2 7.37,12.96Z',
    door: 'M19,14H16V16H19V14M22,21H3V11L11,3H21A1,1 0 0,1 22,4V21M11.83,5L5.83,11H20V5H11.83Z',
    coolant: 'M19 7V5H21V3H13V5H15V7H1V21H23V7H19M21 14.42C20.71 14.13 20.5 14 20 14C19.33 14 19.21 14.21 18.71 14.71S17.33 16 16 16 13.79 15.21 13.29 14.71 12.67 14 12 14C11.78 14 11.63 14.03 11.5 14.08C11.22 14.18 11.05 14.37 10.71 14.71C10.21 15.21 9.33 16 8 16S5.79 15.21 5.29 14.71 4.67 14 4 14C3.5 14 3.29 14.13 3 14.42V9H21V14.42Z',
    washer: 'M11 6C11 5.7 11.1 4.6 11.8 3.8L10 2.4L8.2 3.9C8.9 4.6 9 5.7 9 6C2.7 6.4 0 11 0 11L7 18C7 18 7.7 16.7 9 16.2V18.3C8.4 18.6 8 19.3 8 20C8 21.11 8.9 22 10 22S12 21.11 12 20C12 19.3 11.6 18.6 11 18.3V16.2C12.3 16.7 13 18 13 18L20 11C20 11 17.3 6.5 11 6M9 14.1C8.2 14.3 7.5 14.6 6.9 15.1L2.7 10.9C3.8 9.8 5.8 8.3 9 8.1V14.1M13.1 15.1C12.5 14.7 11.8 14.3 11 14.1V8.1C14.2 8.4 16.2 9.8 17.3 10.9L13.1 15.1M16 1.3L15.3 3.2C14.6 2.9 13.5 2.9 12.7 3.2L12 1.3C13.2 .9 14.8 .9 16 1.3M19 6H17C17 6 17 4.7 16.2 3.9L17.7 2.6C19 4 19 5.9 19 6M2.2 2.6L3.7 3.9C3 4.7 3 6 3 6H1C1 5.9 1 4 2.2 2.6M8 1.3L7.3 3.2C6.6 2.9 5.5 2.9 4.7 3.2L4 1.3C5.2 .9 6.8 .9 8 1.3M22 12V7H24V13H22M22 17H24V15H22',
    pads: 'M12 5C15.86 5 19 8.14 19 12S15.86 19 12 19 5 15.86 5 12 8.14 5 12 5M12 3C7.03 3 3 7.03 3 12S7.03 21 12 21 21 16.97 21 12 16.97 3 12 3M4.58 4.58L3.5 3.5C2.37 4.65 1.47 6.03 .861 7.55L2.3 8C2.84 6.71 3.61 5.56 4.58 4.58M1.71 14.1C1.57 13.42 1.5 12.72 1.5 12C1.5 11.28 1.57 10.58 1.71 9.9L.275 9.46C.098 10.28 0 11.13 0 12S.098 13.72 .275 14.54L1.71 14.1M23.14 7.55C22.53 6.03 21.63 4.65 20.5 3.5L19.42 4.58C20.39 5.56 21.16 6.71 21.7 8L23.14 7.55M.861 16.45C1.47 18 2.37 19.35 3.5 20.5L4.58 19.42C3.61 18.44 2.84 17.29 2.3 16L.861 16.45M19.42 19.42L20.5 20.5C21.63 19.35 22.53 18 23.14 16.45L21.7 16C21.16 17.29 20.39 18.44 19.42 19.42M22.29 9.9C22.43 10.58 22.5 11.28 22.5 12C22.5 12.72 22.43 13.42 22.29 14.1L23.73 14.54C23.9 13.72 24 12.87 24 12S23.9 10.28 23.73 9.46L22.29 9.9Z',
    gear: 'M8 5H4V2H8V5M4 22H8V19H4V22M14 2H10V5H14V2M10 22H14V19H10V22M16 2V5H20V2H16M17 11H13V7H11V11H7V7H5V17H7V13H11V17H13V13H19V7H17V11Z',
    key: 'M9 0C7.3 0 6 1.3 6 3S7.3 6 9 6C10.3 6 11.4 5.2 11.8 4H14V6H16V4H18V2H11.8C11.4 .8 10.3 0 9 0M9 2C9.6 2 10 2.4 10 3S9.6 4 9 4 8 3.6 8 3 8.4 2 9 2M6.5 8C5.8 8 5.3 8.4 5.1 9L3 15V23C3 23.6 3.4 24 4 24H5C5.6 24 6 23.6 6 23V22H18V23C18 23.6 18.4 24 19 24H20C20.6 24 21 23.6 21 23V15L18.9 9C18.7 8.4 18.1 8 17.5 8H6.5M6.5 9.5H17.5L19 14H5L6.5 9.5M6.5 16C7.3 16 8 16.7 8 17.5S7.3 19 6.5 19 5 18.3 5 17.5 5.7 16 6.5 16M17.5 16C18.3 16 19 16.7 19 17.5S18.3 19 17.5 19 16 18.3 16 17.5 16.7 16 17.5 16Z',
    service: 'M20.96 16.45C20.97 16.3 21 16.15 21 16V16.5L20.96 16.45M11 16C11 16.71 11.15 17.39 11.42 18H6V19C6 19.55 5.55 20 5 20H4C3.45 20 3 19.55 3 19V11L5.08 5C5.28 4.42 5.84 4 6.5 4H17.5C18.16 4 18.72 4.42 18.92 5L21 11V16C21 13.24 18.76 11 16 11S11 13.24 11 16M8 13.5C8 12.67 7.33 12 6.5 12S5 12.67 5 13.5 5.67 15 6.5 15 8 14.33 8 13.5M19 10L17.5 5.5H6.5L5 10H19M22.87 21.19L18.76 17.08C19.17 16.04 18.94 14.82 18.08 13.97C17.18 13.06 15.83 12.88 14.74 13.38L16.68 15.32L15.33 16.68L13.34 14.73C12.8 15.82 13.05 17.17 13.93 18.08C14.79 18.94 16 19.16 17.05 18.76L21.16 22.86C21.34 23.05 21.61 23.05 21.79 22.86L22.83 21.83C23.05 21.65 23.05 21.33 22.87 21.19Z',
    lock: 'M7.8 17V15.5C7.8 14.1 6.4 13 5 13S2.2 14.1 2.2 15.5V17C1.6 17 1 17.6 1 18.2V21.7C1 22.4 1.6 23 2.2 23H7.7C8.4 23 9 22.4 9 21.8V18.3C9 17.6 8.4 17 7.8 17M6.5 17H3.5V15.5C3.5 14.7 4.2 14.2 5 14.2S6.5 14.7 6.5 15.5V17M21 3H11L3 11V11.44C3.61 11.17 4.29 11 5 11C7.6 11 9.8 13.06 9.8 15.5V15.75C10.53 16.36 11 17.28 11 18.3V21H22V4C22 3.45 21.55 3 21 3M19 16H16V14H19V16M20 11H5.83L11.83 5H20V11Z',
    highbeam: 'M13,4.8C9,4.8 9,19.2 13,19.2C17,19.2 22,16.5 22,12C22,7.5 17,4.8 13,4.8M13.1,17.2C12.7,16.8 12,15 12,12C12,9 12.7,7.2 13.1,6.8C16,6.9 20,8.7 20,12C20,15.3 16,17.1 13.1,17.2M2,5H9.5C9.3,5.4 9,5.8 8.9,6.4C8.8,6.6 8.8,6.8 8.7,7H2V5M8,11H2V9H8.2C8.1,9.6 8.1,10.3 8,11M8.7,17C8.9,17.8 9.2,18.4 9.6,19H2.1V17H8.7M8.2,15H2V13H8C8.1,13.7 8.1,14.4 8.2,15Z',
    lowbeam: 'M13,4.8C9,4.8 9,19.2 13,19.2C17,19.2 22,16.5 22,12C22,7.5 17,4.8 13,4.8M13.1,17.2C12.7,16.8 12,15 12,12C12,9 12.7,7.2 13.1,6.8C16,6.9 20,8.7 20,12C20,15.3 15.9,17.1 13.1,17.2M8,10.5C8,11 7.9,11.5 7.9,12C7.9,12.2 7.9,12.4 7.9,12.6L2.4,14L1.9,12.1L8,10.5M2,7L9.4,5.1C9.2,5.4 9,5.8 8.9,6.3C8.8,6.6 8.7,7 8.6,7.4L2.5,8.9L2,7M8.2,15.5C8.3,16.2 8.5,16.9 8.7,17.4L2.4,19L1.9,17.1L8.2,15.5Z',
    fog: 'M13,4.8C9,4.8 9,19.2 13,19.2C17,19.2 22,16.5 22,12C22,7.5 17,4.8 13,4.8M13.1,17.2C12.7,16.8 12,15 12,12C12,9 12.7,7.2 13.1,6.8C16,6.9 20,8.7 20,12C20,15.3 16,17.1 13.1,17.2M6,8V11H8C8,11.3 8,11.7 8,12C8,12.3 8,12.7 8,13H6V16H8.4C8.6,16.7 8.8,17.4 9,18H6V21H4V18H2V16H4V13H2V11H4V8H2V6H4V3H6V6H9C9,6.1 8.9,6.2 8.9,6.4C8.7,6.9 8.5,7.4 8.4,8H6Z',
    cruise: 'M22,15C22,17.6 20.8,19.9 18.9,21.3L18.4,20.8L16.3,18.7L17.7,17.3L18.9,18.5C19.4,17.8 19.8,16.9 19.9,16H18V14H19.9C19.7,13.1 19.4,12.3 18.9,11.5L17.7,12.7L16.3,11.3L17.5,10.1C16.8,9.6 15.9,9.2 15,9.1V11H13V9.1C12.1,9.3 11.3,9.6 10.5,10.1L13.5,13.1C13.7,13.1 13.8,13 14,13A2,2 0 0,1 16,15A2,2 0 0,1 14,17A2,2 0 0,1 12,15C12,14.8 12,14.7 12.1,14.5L9.1,11.5C8.6,12.2 8.2,13.1 8.1,14H10V16H8.1C8.3,16.9 8.6,17.7 9.1,18.5L10.3,17.3L11.7,18.7L9.1,21.3C7.2,19.9 6,17.6 6,15A8,8 0 0,1 14,7A8,8 0 0,1 22,15M6.7,5.3L3.4,2L2,3.4L5.3,6.7L4,8H8V4L6.7,5.3Z'
  };
  // [id, icon, colour, name, English meaning, English action, Pidgin meaning + action]
  const L = [
    ['engine', 'engine', 'amber', 'Check engine light', 'The engine computer has found a fault — it can be small (loose fuel cap) or serious (misfire, sensor, catalytic converter).', 'If steady: drive gently and get a diagnostic scan soon. If FLASHING: slow down and stop — the engine is misfiring and can damage the catalytic converter.', 'Engine computer don see wahala for engine. If e just dey on, drive jeje go do scan quick. If e dey blink, slow down park — engine dey misfire, e fit spoil am pass.'],
    ['oil', 'oil', 'red', 'Engine oil pressure', 'The engine is not getting enough oil pressure. Driving on can destroy the engine within minutes.', 'Stop safely and switch off NOW. Check the oil level. Do not drive until it is fixed.', 'Engine no dey get enough oil. Park sharp-sharp, off the engine, check oil. No drive am like that o — engine fit knock for few minutes.'],
    ['temp', 'temp', 'red', 'Engine overheating', 'The engine coolant is too hot. Driving on can blow the head gasket or warp the engine.', 'Stop and switch off. Wait 30 minutes — never open the radiator cap while hot. Check coolant and fan.', 'Engine don too hot. Park, off am, wait like 30 minutes. No open radiator cover when e still hot — hot water fit burn you. Check water and fan.'],
    ['battery', 'battery', 'red', 'Battery / charging fault', 'The alternator is not charging the battery. The car will run on battery power only and soon die.', 'Switch off AC, radio and extra lights. Drive straight to a workshop or home. Do not switch off the engine on the way if you can avoid it.', 'Alternator no dey charge battery. Motor dey use only battery power, e go soon die. Off AC and radio, drive straight go mechanic. No off engine for road if you fit avoid am.'],
    ['brake', 'brake', 'red', 'Brake system warning', 'Brake fluid is low, the brake system has a fault, or the handbrake is still on.', 'First release the handbrake. If the light stays on, stop and check brake fluid. Do not drive if the pedal feels soft.', 'Brake get problem — brake oil fit don low, or handbrake still dey up. Release handbrake first. If light still dey, park check brake oil. If brake pedal soft, no drive am at all.'],
    ['handbrake', 'handbrake', 'red', 'Parking brake on', 'The handbrake (parking brake) is engaged.', 'Release it fully before driving. Driving with it on overheats the rear brakes.', 'Handbrake still dey up. Release am finish before you move. If you drive with am, back brake go hot and spoil.'],
    ['abs', 'abs', 'amber', 'ABS warning', 'The anti-lock braking system is off because of a fault. Normal brakes still work, but wheels can lock in an emergency stop.', 'Drive carefully, keep more distance and get the ABS sensor checked.', 'ABS no dey work. Normal brake still dey, but if you match brake hard, tyre fit lock and motor slide. Drive softly, give space, go check ABS sensor.'],
    ['airbag', 'airbag', 'red', 'Airbag (SRS) fault', 'There is a fault in the airbag system — the airbags may NOT open in a crash.', 'Get it checked as soon as possible. Do not ignore it.', 'Airbag system get fault — if accident happen, airbag fit no open. Go check am quick, no just leave am.'],
    ['tyre', 'tyre', 'amber', 'Low tyre pressure (TPMS)', 'One or more tyres has low air pressure.', 'Check all tyres and pump to the pressure on the door sticker. Look for a nail or puncture.', 'One tyre or more no get enough air. Check all tyre, pump am reach the pressure wey dey door sticker. Check if nail dey inside — go vulcanizer.'],
    ['esp', 'esp', 'amber', 'Stability / traction control', 'FLASHING: the system is working to stop wheel spin on a slippery road. STEADY: the system is off or faulty.', 'Flashing: ease off the throttle. Steady: drive carefully and have it checked.', 'If e dey blink, e mean say motor dey slide and the system dey help you — reduce speed. If e just dey on, the system don off or spoil — drive gently, go check am.'],
    ['steer', 'steer', 'red', 'Power steering fault', 'The power steering has a fault. Steering may become very heavy.', 'Drive slowly with both hands firmly on the wheel and get it checked.', 'Power steering get fault — steering fit become heavy well-well. Hold steering with two hands, drive slow, go mechanic.'],
    ['fuel', 'fuel', 'amber', 'Low fuel', 'The fuel tank is nearly empty — usually 40–60 km of driving left.', 'Go to the nearest filling station. Running dry can damage the fuel pump.', 'Fuel don almost finish. Go filling station wey near. If fuel finish for tank, e fit spoil fuel pump.'],
    ['belt', 'belt', 'red', 'Seatbelt reminder', 'Driver or passenger seatbelt is not fastened.', 'Buckle up — it is the law and it saves lives.', 'Person never wear seatbelt. Wear am — na law, and e dey save life. FRSC go catch you too.'],
    ['door', 'door', 'red', 'Door open', 'One or more doors is not fully closed.', 'Stop and close all doors properly before moving.', 'One door never close well. Stop, close all the door well before you move.'],
    ['bonnet', 'bonnet', 'red', 'Bonnet open', 'The bonnet (hood) is not fully closed.', 'Stop and close it — it can fly open at speed and block your view.', 'Bonnet never close well. Stop close am — e fit open for road when you dey speed, block your eye.'],
    ['boot', 'boot', 'red', 'Boot open', 'The boot (trunk) is not fully closed.', 'Close it before driving so nothing falls out and fumes do not enter.', 'Boot never close well. Close am before you drive, make load no fall comot.'],
    ['glow', 'glow', 'amber', 'Glow plug (diesel)', 'On a diesel engine the glow plugs are warming up. If it stays on or flashes while driving, there is an engine fault.', 'Wait for it to go out before starting. If it flashes while driving, get a scan.', 'For diesel engine, glow plug dey warm. Wait make light off before you start. If e dey blink when you dey drive, engine get fault — go do scan.'],
    ['dpf', 'dpf', 'amber', 'Diesel particulate filter', 'The DPF (soot filter) on a diesel is getting blocked.', 'Drive at steady highway speed for 15–20 minutes to clean it. If it stays on, see a mechanic.', 'Diesel filter don block with soot. Drive for express steady like 15–20 minutes make e clean. If light no off, go mechanic.'],
    ['coolant', 'coolant', 'amber', 'Low coolant', 'The coolant (radiator water) level is low.', 'When the engine is COLD, top up with coolant and check for leaks.', 'Radiator water don low. When engine don cold, add coolant, check if e dey leak.'],
    ['washer', 'washer', 'amber', 'Low washer fluid', 'The windscreen washer bottle is nearly empty.', 'Top up with water and screen-wash.', 'Water for windscreen washer don almost finish. Fill am with water and screen-wash.'],
    ['pads', 'pads', 'amber', 'Brake pads worn', 'The brake pads are worn thin.', 'Replace the brake pads soon — worn pads damage the discs and increase stopping distance.', 'Brake pad don wear finish. Change am quick — if you leave am, e go chop disc and brake no go hold well.'],
    ['gear', 'gear', 'red', 'Transmission / gearbox warning', 'The automatic gearbox has a fault or is overheating.', 'Stop and let it cool. If it comes back, drive gently to a workshop — do not tow an automatic far on its wheels.', 'Gearbox get problem or don too hot. Park make e cool. If e still show, drive softly go mechanic.'],
    ['key', 'key', 'amber', 'Key / immobiliser', 'The car does not recognise the key, or the key battery is low.', 'Try the spare key or replace the key battery. If the car will not start, call Robotik Fix.', 'Motor no recognise the key, or key battery don low. Try spare key or change key battery. If motor no gree start, call Robotik Fix.'],
    ['service', 'service', 'amber', 'Service due', 'The car is due for its scheduled service (oil change and checks).', 'Book a service soon to avoid bigger repairs.', 'Time don reach to service the motor — oil change and checks. Book service quick so bigger wahala no come.'],
    ['water', 'water', 'amber', 'Water in fuel (diesel)', 'Water has collected in the diesel fuel filter.', 'Have the filter drained soon. Bad fuel can damage the injectors.', 'Water don enter diesel filter. Make dem drain am quick — bad fuel fit spoil injector.'],
    ['lock', 'lock', 'red', 'Security / anti-theft', 'Flashing when parked is normal (alarm armed). On while driving means a security system fault.', 'If it stays on and the car will not start, try the spare key or call for help.', 'If e dey blink when motor park, normal — alarm dey on. If e dey on when you dey drive or motor no start, security system get fault — try spare key or call help.'],
    ['highbeam', 'highbeam', 'blue', 'High beam (full lights) on', 'Your headlights are on full beam.', 'Switch to dipped lights when cars are coming towards you — full beam blinds other drivers.', 'Your headlight dey for full. When motor dey come from front, dim am — full light dey blind other drivers.'],
    ['lowbeam', 'lowbeam', 'green', 'Headlights on', 'Your dipped headlights are on.', 'Normal. Use them at night, in rain and in dust.', 'Your headlight dey on. Normal — use am for night, rain and when dust plenty.'],
    ['fog', 'fog', 'green', 'Fog lights on', 'Your front fog lights are on.', 'Use only in fog, heavy rain or harmattan haze — switch off in clear weather.', 'Fog light dey on. Use am only for fog, heavy rain or harmattan — off am when weather clear.'],
    ['indicator', 'indicator', 'green', 'Indicators / hazard lights', 'Your turn signals (or both, for hazard lights) are flashing.', 'Cancel after turning. Very fast flashing means a bulb has blown.', 'Your trafficator dey on. Off am after you turn. If e dey blink too fast, one bulb don blow.'],
    ['cruise', 'cruise', 'green', 'Cruise control on', 'Cruise control is holding your speed.', 'Do not use it in traffic, rain or on bad roads.', 'Cruise control dey hold speed for you. No use am for traffic, rain or bad road.'],
  ];
  const byId = Object.fromEntries(L.map(x => [x[0], x]));
  const icon = (id, size = 72) => { const x = byId[id];
    return MDI[x[1]] ? `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="color:${C[x[2]]}" role="img" aria-label="${esc(x[3])}"><path fill="currentColor" d="${MDI[x[1]]}"/></svg>`
      : `<svg viewBox="0 0 64 64" width="${size}" height="${size}" style="color:${C[x[2]]}" role="img" aria-label="${esc(x[3])}">${I[x[1]]}</svg>`; };
  let MGW_T = null; let AUTO_CLOSE_MS = 20000; const AUTO_CLOSE_MS_SET = ms => { AUTO_CLOSE_MS = ms; };
  const LEVEL = { red: '🔴 Stop now / Park sharp-sharp', amber: '🟠 Check soon / Check am quick', green: '🟢 Information / Na info', blue: '🔵 Information / Na info' };
  function card(id) {
    const x = byId[id];
    return `<div style="text-align:center"><div style="display:inline-grid;place-items:center;width:110px;height:110px;border-radius:24px;background:#0b1220;box-shadow:inset 0 0 18px rgba(0,0,0,.6),0 6px 16px -6px ${C[x[2]]}">${icon(id, 80)}</div>
      <h2 style="margin:10px 0 2px">${esc(x[3])}</h2><div class="small" style="color:${C[x[2]]};font-weight:700">${LEVEL[x[2]]}</div></div>
      <div class="card" style="margin-top:12px"><div class="small muted" style="font-weight:700">🇬🇧 ENGLISH</div><p style="margin:4px 0">${esc(x[4])}</p><p style="margin:4px 0"><b>What to do:</b> ${esc(x[5])}</p></div>
      <div class="card"><div class="small muted" style="font-weight:700">🇳🇬 PIDGIN</div><p style="margin:4px 0">${esc(x[6])}</p></div>`;
  }
  // ---- 3 times a day: morning (5–12), afternoon (12–17), evening (17–23) ----
  const slot = (d = new Date()) => { const h = d.getHours(); return h >= 5 && h < 12 ? 'm' : h >= 12 && h < 17 ? 'a' : h >= 17 && h < 23 ? 'e' : null; };
  const st = () => (S.settings.wl = S.settings.wl || { day: '', shown: [], seen: [] });
  function pick() {
    const w = st(); let left = L.map(x => x[0]).filter(id => !w.seen.includes(id));
    if (!left.length) { w.seen = []; left = L.map(x => x[0]); }
    // red (most important) signs come up a little more often
    const pool = left.flatMap(id => byId[id][2] === 'red' ? [id, id] : [id]);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  // drivers (phone joined as a driver) see a sign 3 times a day; vehicle owners once a day
  const isDriver = () => !!(S.me && (S.me.server || S.owner));
  const perDay = () => isDriver() ? 3 : 1;
  function due(now = new Date()) {
    if (S.settings.wlOff || SEC.st.locked || !S.vehicles.length) return false;
    const s = slot(now); if (!s) return false;
    const w = st(), d = today();
    if (w.day !== d) { w.day = d; w.shown = []; }
    return w.shown.length < perDay() && !w.shown.includes(s);
  }
  function show(id, auto) {
    id = id || pick(); const w = st();
    if (!w.seen.includes(id)) w.seen.push(id);
    if (auto) { const s = slot(); if (s && !w.shown.includes(s)) w.shown.push(s); }
    save();
    const n = w.seen.length;
    sheet(`<div class="small muted" style="text-align:center">🚦 Know your dashboard · sign ${n} of ${L.length}</div>${card(id)}
      <div class="grid2"><button class="btn" id="wlnext">Next sign</button><button class="btn ghost" id="wlall">See all signs</button></div>
      <button class="btn wa block" id="wlask" style="margin-top:8px">This light is ON in my car — ask Robotik Fix</button>
      <button class="btn ghost block" id="wlok" style="margin-top:8px">Got it</button>
      ${auto ? `<div style="height:4px;border-radius:2px;background:var(--line);margin-top:10px;overflow:hidden"><div id="wlbar" style="height:100%;width:100%;background:${C[byId[id][2]]};transition:width 20s linear"></div></div>
        <p class="small muted" style="text-align:center;margin:6px 0 0">Closes by itself in 20 seconds · ${isDriver() ? 'one sign morning, afternoon and evening' : 'one sign a day'} · <a href="#" id="wloff">Turn off</a></p>` : ''}`, el => {
      if (auto) { requestAnimationFrame(() => { const b = $('#wlbar', el); if (b) b.style.width = '0%'; });
        clearTimeout(MGW_T); MGW_T = setTimeout(() => { if ($('#wlbar')) closeSheet(); }, AUTO_CLOSE_MS); }
      $('#wlnext', el).onclick = () => show(pick(), false);
      $('#wlall', el).onclick = () => { closeSheet(); go('svc', 'warnlights'); };
      $('#wlok', el).onclick = closeSheet;
      $('#wlask', el).onclick = () => window.open(waLink(`Hello Robotik Fix, the "${byId[id][3]}" warning light is on in my car${curV() && V(curV()) ? ' (' + V(curV()).name + ' ' + (V(curV()).plate || '') + ')' : ''}. What should I do?`), '_blank', 'noopener');
      if ($('#wloff', el)) $('#wloff', el).onclick = e => { e.preventDefault(); S.settings.wlOff = true; save(); closeSheet(); toast('Daily warning-light tips turned off — turn on again under Warning Lights'); };
    });
  }
  // never interrupt: only on the Home screen, no window open, and the user has not touched the phone for a few seconds
  let lastTouch = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true, capture: true }));
  function maybeShow(force) { if (due() && !$('#scrim') && (force || (nav.page === 'home' && Date.now() - lastTouch > 3500))) show(null, true); }
  // ---- the guide page ----
  function page(el) {
    const groups = [['red', '🔴 Red — stop as soon as it is safe'], ['amber', '🟠 Amber — check soon'], ['green', '🟢 Green / 🔵 Blue — information']];
    el.innerHTML = `<div class="card small">Tap any light for its meaning in English and Pidgin. A random sign also pops up to help you learn them: drivers see one in the morning, afternoon and evening; vehicle owners see one a day.
      <label class="row" style="margin-top:8px"><input type="checkbox" id="wlon" style="width:auto" ${S.settings.wlOff ? '' : 'checked'}> Show me a daily sign</label></div>
      ${groups.map(([c, t]) => `<h3>${t}</h3><div class="wlgrid">${L.filter(x => x[2] === c || (c === 'green' && x[2] === 'blue')).map(x => `<button class="wlcell" data-wl="${x[0]}"><span class="wlico">${icon(x[0], 44)}</span><span>${esc(x[3])}</span></button>`).join('')}</div>`).join('')}
      <p class="small muted">Icons: Material Design Icons by Pictogrammers (Apache 2.0) and Robotik Fix drawings. Symbols vary a little between makes. Always check your owner's manual — and if a red light comes on, stop safely and call Robotik Fix: ${esc(WS.phone || '0803 251 6258')}.</p>`;
    $('#wlon', el).onchange = e => { S.settings.wlOff = !e.target.checked; save(); toast(e.target.checked ? 'Daily signs on' : 'Daily signs off'); };
    $$('[data-wl]', el).forEach(b => b.onclick = () => show(b.dataset.wl, false));
  }
  // ---- wiring (nothing removed) ----
  G3.dash = '<path d="M5 17a8 8 0 1 1 14 0"/><path d="M12 13l3-4"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/><path d="M8 18h8"/>';
  const tile = ['warnlights', 'dash', 'Warning Lights', 'amber'];
  const grp = TILE_GROUPS.find(g => /smart/i.test(g[0])) || TILE_GROUPS[0];
  grp[1].push(tile); TILE.warnlights = tile;
  SVC_INTRO.warnlights = 'What each dashboard warning light means — in English and Pidgin — and what to do.';
  SVC.warnlights = page;
  if (typeof MGS !== 'undefined') { /* searchable through the tile; extra words below */ }
  const css = document.createElement('style');
  css.textContent = `.wlgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px}.wlcell{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:12px;cursor:pointer}
    .wlico{display:grid;place-items:center;width:58px;height:58px;border-radius:14px;background:#0b1220}`;
  document.head.appendChild(css);
  // after the daily reminders, if no other window is open
  setTimeout(() => maybeShow(), 4500);
  setInterval(() => { if (document.visibilityState === 'visible') maybeShow(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => maybeShow(), 4500); });
  if (!SEC.st.locked && S.vehicles.length && (nav.page === 'home' || nav.page === 'more')) render();
  return { show, due, slot, list: L, maybeShow, perDay, isDriver, _setAutoClose: ms => { AUTO_CLOSE_MS_SET(ms); } };
})();
