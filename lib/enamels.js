// The five colours of the page. Each is the enamel of that channel's chime:
// `ink` is the colour as print on black, `lamp` the light it throws on the
// sand, in linear RGB. A colour on the page always means a note is sounding.
const enamels = {
  writing: { ink: "#52dba8", lamp: [0.04, 0.8, 0.48] },
  instruments: { ink: "#ff7c57", lamp: [1, 0.17, 0.05] },
  worlds: { ink: "#f7e4c6", lamp: [1, 0.82, 0.56] },
  art: { ink: "#7db2ff", lamp: [0.1, 0.42, 1] },
  music: { ink: "#ffb84d", lamp: [1, 0.5, 0.05] },
};

module.exports = enamels;
