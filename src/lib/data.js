export const data = {
    minimo_ced: 215.01,
    conceptos_comunes: { 
        plus_asistencia_puntualidad: 126.40,
        precio_domingo: 0.61,
        precio_festivo_local: 2.49,
        precio_festivo_no_local: 3.11,
        precio_festivo_especial: 6.24,
        precio_dieta: 12.47 
    },
    categorias: {
        tes_conductor: {
            nombre: "TES Conductor",
            salario_base: 1622.32, 
            comp_formacion: 279.80,
            precio_nocturnidad: 0.83,
            trienios: { "0": 0.00, "1": 27.48, "2": 54.95, "3": 82.42, "4": 109.88, "5": 137.35, "6": 164.82, "7": 192.29 },
            precio_hora: { "0": 16.29, "1": 16.52, "2": 16.76, "3": 16.99, "4": 17.23, "5": 17.46, "6": 17.70, "7": 17.93 }
        },
        tes_ayudante: {
            nombre: "TES Ayudante",
            salario_base: 1512.13, 
            comp_formacion: 260.36,
            precio_nocturnidad: 0.71,
            trienios: { "0": 0.00, "1": 23.93, "2": 47.88, "3": 71.80, "4": 95.75, "5": 119.68, "6": 143.62, "7": 167.56 },
            precio_hora: { "0": 15.18, "1": 15.38, "2": 15.59, "3": 15.79, "4": 16.00, "5": 16.20, "6": 16.41, "7": 16.61 }
        },
        tes_portalliteras: {
            nombre: "TES Portalliteras",
            salario_base: 1467.04, 
            comp_formacion: 252.39,
            precio_nocturnidad: 0.67,
            trienios: { "0": 0.00, "1": 22.50, "2": 45.00, "3": 67.51, "4": 90.00, "5": 112.51, "6": 135.00, "7": 157.50 },
            precio_hora: { "0": 14.72, "1": 14.92, "2": 15.11, "3": 15.30, "4": 15.49, "5": 15.69, "6": 15.88, "7": 16.07 }
        },
        cap_trafic: {
            nombre: "Cap de Tràfic",
            salario_base: 1684.13,
            comp_formacion: 290.71,
            precio_nocturnidad: 0.88,
            trienios: { "0": 0.00, "1": 30.41, "2": 60.81, "3": 91.19, "4": 121.60, "5": 152.00, "6": 182.41, "7": 212.82 },
            precio_hora: { "0": 16.91, "1": 17.17, "2": 17.43, "3": 17.69, "4": 17.95, "5": 18.21, "6": 18.47, "7": 18.73 }
        },
        cap_equip: {
            nombre: "Cap d'Equip",
            salario_base: 1606.19,
            comp_formacion: 276.96,
            precio_nocturnidad: 0.82,
            trienios: { "0": 0.00, "1": 27.78, "2": 55.53, "3": 83.31, "4": 111.07, "5": 138.84, "6": 166.61, "7": 194.38 },
            precio_hora: { "0": 16.12, "1": 16.36, "2": 16.60, "3": 16.84, "4": 17.08, "5": 17.31, "6": 17.55, "7": 17.79 }
        },
        dui: {
            nombre: "DUI (Enfermero)",
            salario_base: 1889.65,
            comp_formacion: 326.98,
            precio_nocturnidad: 0.84,
            trienios: { "0": 0.00, "1": 37.34, "2": 74.69, "3": 112.03, "4": 149.38, "5": 186.71, "6": 224.06, "7": 261.39 },
            precio_hora: { "0": 18.98, "1": 19.30, "2": 19.62, "3": 19.94, "4": 20.26, "5": 20.58, "6": 20.90, "7": 21.22 }
        },
        mecanico: {
            nombre: "Mecánico",
            salario_base: 1587.78,
            comp_formacion: 273.70,
            precio_nocturnidad: 0.78,
            trienios: { "0": 0.00, "1": 27.15, "2": 54.30, "3": 81.44, "4": 108.58, "5": 135.73, "6": 162.88, "7": 190.02 },
            precio_hora: { "0": 15.94, "1": 16.17, "2": 16.40, "3": 16.64, "4": 16.87, "5": 17.10, "6": 17.33, "7": 17.57 }
        },
        telefonista: {
            nombre: "Telefonista",
            salario_base: 1291.11,
            comp_formacion: 221.35,
            precio_nocturnidad: 0.74,
            trienios: { "0": 0.00, "1": 25.38, "2": 50.74, "3": 76.13, "4": 101.50, "5": 126.88, "6": 152.24, "7": 177.62 },
            precio_hora: { "0": 12.95, "1": 13.17, "2": 13.39, "3": 13.60, "4": 13.82, "5": 14.04, "6": 14.25, "7": 14.47 }
        }
    }
};

export function getCategoryData(categoryKey) {
    return data.categorias[categoryKey] || null;
}

export function getPriceHour(categoryKey, trienio) {
    const cat = getCategoryData(categoryKey);
    return cat ? cat.precio_hora[trienio] || 0 : 0;
}
