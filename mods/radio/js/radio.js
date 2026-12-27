(function () {
  const stations = [
    {
      id: "rmf",
      name: "RMF FM",
      shortName: "RMF",
      tone: "rmf"
    },
    {
      id: "eska",
      name: "Eska",
      shortName: "ESK",
      tone: "eska"
    },
    {
      id: "zet",
      name: "Radio ZET",
      shortName: "ZET",
      tone: "zet"
    }
  ];

  const els = {
    grid: document.getElementById("stationGrid"),
    signal: document.getElementById("radioSignal"),
    title: document.getElementById("radioTitle"),
    subtitle: document.getElementById("radioSubtitle"),
    spectrum: document.getElementById("radioSpectrum"),
    toggle: document.getElementById("radioToggle"),
    stop: document.getElementById("radioStop")
  };

  let activeStation = null;

  function renderStations() {
    els.grid.innerHTML = "";

    stations.forEach((station) => {
      const button = document.createElement("button");
      button.className = `station-card station-${station.tone}`;
      button.type = "button";
      button.dataset.station = station.id;
      button.innerHTML = `
        <span class="station-logo logo-missing">${station.shortName}</span>
        <strong>${station.name}</strong>
      `;

      button.addEventListener("click", () => selectStation(station));
      els.grid.appendChild(button);
    });
  }

  function selectStation(station) {
    activeStation = station;
    document.querySelectorAll(".station-card").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.station === station.id);
    });

    els.signal.textContent = "TUNING";
    els.title.textContent = station.name;
    els.subtitle.textContent = "Łączę…";
    window.IFRadio.play(station.id, 1, () => {
      els.signal.textContent = "ERROR";
      els.subtitle.textContent = "Stacja nie odpowiada.";
      els.toggle.textContent = "Odtwórz";
      els.spectrum.classList.remove("is-playing");
    });
    els.signal.textContent = "ON AIR";
    els.subtitle.textContent = `Gra: ${station.name}`;
    els.toggle.textContent = "Stop";
    els.spectrum.classList.add("is-playing");
  }

  function stopRadio() {
    window.IFRadio.stop();
    activeStation = null;
    els.signal.textContent = "STANDBY";
    els.title.textContent = "Wybierz stację";
    els.subtitle.textContent = "RMF FM, Eska albo Radio ZET";
    els.toggle.textContent = "Odtwórz";
    els.spectrum.classList.remove("is-playing");
    document.querySelectorAll(".station-card").forEach((button) => button.classList.remove("is-active"));
  }

  els.toggle.addEventListener("click", () => {
    if (activeStation) stopRadio();
    else selectStation(stations[0]);
  });

  els.stop.addEventListener("click", stopRadio);

  renderStations();
})();
