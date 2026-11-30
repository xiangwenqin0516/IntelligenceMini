Component({
  options: { addGlobalClass: true },
  properties: {
    /** [{ label, value, sub, color }] */
    items: { type: Array, value: [] },
    columns: { type: Number, value: 2 },
  },
})
