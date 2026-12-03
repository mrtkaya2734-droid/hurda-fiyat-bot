# Defter'i konsol penceresi olmadan masaüstü uygulaması olarak açar.
# Windows'ta çift tıklayın (pythonw ile açılır).
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from masaustu import main  # noqa: E402

sys.exit(main())
