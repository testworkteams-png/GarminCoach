on run argv
    set resultBox to display dialog (item 1 of argv) with title "VitalArc · Yayın onayı" buttons {"Vazgeç", "Yayınla"} default button "Vazgeç" cancel button "Vazgeç" with icon caution giving up after 180
    if gave up of resultBox then return "timeout"
    return button returned of resultBox
end run
