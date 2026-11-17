"""Turn the free-text 'Specs / Attributes' cell into separate searchable fields (DAT-04).

Each field comes back as (name, text_value, number_value, unit). A field that cannot
be found is simply left out, so a missing row means 'unknown' (never a guessed value).
The product name is used as a fallback because some specs cells are empty or very short.
"""
import re

# Field names the team can filter on, per category (DAT-04-T1)
SPEC_FIELDS = {
    "CPU": ["brand", "socket", "cores"],
    "Motherboard": ["socket", "chipset", "form_factor", "memory_type"],
    "RAM": ["capacity_gb", "memory_type", "speed_mts", "form"],
    "GPU": ["gpu_brand", "gpu_model", "vram_gb", "memory_type"],
    "PSU": ["wattage_w", "efficiency", "modular"],
    "SSD": ["capacity_gb", "interface", "protocol"],
    "CPU Cooler": ["cooler_type", "radiator_mm", "height_mm", "sockets"],
    "Case": ["form_factors", "max_gpu_mm"],
    "Case Fan": ["size_mm", "pwm", "rgb"],
    "Wi-Fi Card": ["wifi_standard", "interface"],
}

SOCKET_PATTERN = re.compile(r"\b(AM[45])\b|\bLGA\s?-?\s?(\d{4})\b|\bSocket\s+(\d{4})\b", re.I)
BARE_LGA_PATTERN = re.compile(r"\b(1851|1700|1200|1151|1150|1155|1156)\b")


def _text(value):
    return "" if value is None else str(value)


def _socket(*texts):
    """First CPU socket mentioned, e.g. AM5 or LGA1700."""
    for text in texts:
        match = SOCKET_PATTERN.search(text)
        if match:
            if match.group(1):
                return match.group(1).upper()
            return "LGA" + (match.group(2) or match.group(3))
    return None


def _first(patterns, *texts):
    for text in texts:
        for pattern in patterns:
            match = re.search(pattern, text, re.I)
            if match:
                return match
    return None


def _form_factor(*texts):
    for text in texts:
        if re.search(r"\bE-?ATX\b", text, re.I):
            return "E-ATX"
        if re.search(r"\b(Micro[- ]?ATX|M-?ATX|mATX)\b", text, re.I):
            return "Micro-ATX"
        if re.search(r"\bMini[- ]?ITX\b", text, re.I):
            return "Mini-ITX"
        if re.search(r"\bATX\b", text):
            return "ATX"
    return None


def _form_factor_list(text):
    found = []
    if re.search(r"\bE-?ATX\b", text, re.I):
        found.append("E-ATX")
    if re.search(r"\bATX\b", re.sub(r"E-?ATX|Micro[- ]?ATX|M-?ATX|mATX", "", text, flags=re.I)):
        found.append("ATX")
    if re.search(r"\b(Micro[- ]?ATX|M-?ATX|mATX)\b", text, re.I):
        found.append("Micro-ATX")
    if re.search(r"\bMini[- ]?ITX\b", text, re.I):
        found.append("Mini-ITX")
    return ", ".join(found) if found else None


def _to_gb(amount, unit):
    unit = unit.upper()
    number = float(amount)
    if unit.startswith("T"):
        number *= 1000
    return int(number) if number == int(number) else number


def extract_specs(category, name, specs, architecture=None):
    """Return a list of (field, text_value, number_value, unit) for one product."""
    name, specs = _text(name), _text(specs)
    both = specs + " " + name
    out = []

    def add(field, text=None, number=None, unit=None):
        out.append((field, text, number, unit))

    if category == "CPU":
        arch = _text(architecture).lower()
        if arch in ("ryzen", "amd") or re.search(r"\b(AMD|Ryzen)\b", both, re.I):
            add("brand", "AMD")
        elif arch == "intel" or re.search(r"\b(Intel|Core)\b", both, re.I):
            add("brand", "Intel")
        socket = _socket(specs, name)
        if not socket:
            bare = BARE_LGA_PATTERN.search(name) or BARE_LGA_PATTERN.search(specs)
            socket = "LGA" + bare.group(1) if bare else None
        if socket:
            add("socket", socket)
        cores = _first([r"(\d+)[- ]?cores?\b"], specs, name)
        if cores:
            add("cores", None, int(cores.group(1)), "cores")

    elif category == "Motherboard":
        socket = _socket(name, specs)
        if not socket:
            bare = BARE_LGA_PATTERN.search(name)
            socket = "LGA" + bare.group(1) if bare else None
        if socket:
            add("socket", socket)
        chipset = _first([r"\b([ABHXZW]\d{3}E?)\b"], name, specs)
        if chipset:
            add("chipset", chipset.group(1).upper())
        form = _form_factor(name, specs)
        if form:
            add("form_factor", form)
        memory = _first([r"\b(DDR[45])\b"], specs, name)
        if memory:
            add("memory_type", memory.group(1).upper())

    elif category == "RAM":
        capacity = _first([r"(\d+)\s*GB"], specs, name)
        if capacity:
            add("capacity_gb", None, int(capacity.group(1)), "GB")
        memory = _first([r"\b(DDR[345])\b"], specs, name)
        if memory:
            add("memory_type", memory.group(1).upper())
        speed = _first([r"(\d{4,5})\s*(?:MT/s|MHz)", r"DDR\d\W+(\d{4})\b"], specs, name)
        if speed:
            add("speed_mts", None, int(speed.group(1)), "MT/s")
        if re.search(r"SO-?DIMM", both, re.I):
            add("form", "SO-DIMM")
        elif re.search(r"DIMM", both, re.I):
            add("form", "DIMM")

    elif category == "GPU":
        model_match = _first([
            r"\b(RTX)\s?(PRO\s?)?(\d{3,4})(\s?(?:Ti|SUPER))*",
            r"\b(RX)\s?(\d{4})(\s?(?:XTX|XT|GRE))?",
            r"\b(ARC)\s?([AB]\d{3})",
        ], specs, name)
        if model_match:
            model = re.sub(r"\s+", " ", model_match.group(0).strip().upper())
            model = re.sub(r"^(RTX|RX|ARC)(?=\d|[AB]\d)", r"\1 ", model)
            model = re.sub(r"(\d)(TI|SUPER|XTX|XT|GRE)\b", r"\1 \2", model)
            add("gpu_model", model)
            add("gpu_brand", "NVIDIA" if model.startswith("RTX") else "AMD" if model.startswith("RX") else "Intel")
        vram = _first([r"(\d+)\s*GB"], specs, name)
        if vram:
            add("vram_gb", None, int(vram.group(1)), "GB")
        memory = _first([r"\b(GDDR\d+X?)\b"], specs, name)
        if memory:
            add("memory_type", memory.group(1).upper())

    elif category == "PSU":
        watts = _first([r"(\d{3,4})\s*W(?:att)?s?\b", r"^\s*(\d{3,4})\b"], specs, name)
        if watts:
            add("wattage_w", None, int(watts.group(1)), "W")
        tier = _first([r"\b(Bronze|Silver|Gold|Platinum|Titanium)\b"], specs, name)
        if tier:
            add("efficiency", tier.group(1).title())
        if re.search(r"Non[- ]?Modular", both, re.I):
            add("modular", "Non-modular")
        elif re.search(r"Semi[- ]?Modular", both, re.I):
            add("modular", "Semi-modular")
        elif re.search(r"Fully[- ]?Mod|Fully\b", both, re.I):
            add("modular", "Fully modular")

    elif category == "SSD":
        capacity = _first([r"(\d+(?:\.\d+)?)\s*(TB|GB)\b", r"\b(\d+)\s*(T)\b"], specs, name)
        if capacity:
            add("capacity_gb", None, _to_gb(capacity.group(1), capacity.group(2)), "GB")
        if re.search(r"M\.2", both, re.I):
            add("interface", "M.2")
        elif re.search(r"SATA|Serial ATA", both, re.I):
            add("interface", "SATA")
        if re.search(r"NVMe", both, re.I):
            add("protocol", "NVMe")
        elif re.search(r"SATA|Serial ATA", both, re.I):
            add("protocol", "SATA")

    elif category == "CPU Cooler":
        if re.search(r"AIO|liquid", both, re.I):
            add("cooler_type", "AIO liquid")
        elif re.search(r"\bAir\b", both, re.I):
            add("cooler_type", "Air")
        radiator = _first([r"(\d{3})\s*mm\s*radiator"], specs)
        if radiator:
            add("radiator_mm", None, int(radiator.group(1)), "mm")
        height = _first([r"(\d{2,3})\s*mm\s*height"], specs)
        if height:
            add("height_mm", None, int(height.group(1)), "mm")
        socket_names = []
        for match in SOCKET_PATTERN.finditer(specs):
            socket_names.append(match.group(1).upper() if match.group(1) else "LGA" + (match.group(2) or match.group(3)))
        if socket_names and "not published" not in specs.lower():
            add("sockets", " / ".join(dict.fromkeys(socket_names)))

    elif category == "Case":
        forms = _form_factor_list(specs) or _form_factor_list(name)
        if forms:
            add("form_factors", forms)
        gpu = _first([r"GPU[^;]*?(\d+(?:\.\d+)?)\s*(mm|cm)"], specs)
        if gpu:
            number = float(gpu.group(1)) * (10 if gpu.group(2).lower() == "cm" else 1)
            add("max_gpu_mm", None, int(round(number)), "mm")

    elif category == "Case Fan":
        size = _first([r"(\d{2,3})\s*mm"], specs, name)
        if size:
            add("size_mm", None, int(size.group(1)), "mm")
        else:
            cm = _first([r"\b(\d{2})\s*cm\b"], name)
            if cm:
                add("size_mm", None, int(cm.group(1)) * 10, "mm")
        if re.search(r"\bPWM\b", both, re.I):
            add("pwm", "yes")
        if re.search(r"A?-?RGB", both, re.I):
            add("rgb", "yes")

    elif category == "Wi-Fi Card":
        wifi = _first([r"Wi-?Fi\s?(\d[E]?)\b"], specs, name)
        if wifi:
            add("wifi_standard", "Wi-Fi " + wifi.group(1).upper())
        if re.search(r"M\.2", specs + name, re.I):
            add("interface", "M.2")
        elif re.search(r"PCI[- ]?E", specs + name, re.I):
            add("interface", "PCIe")

    return out
