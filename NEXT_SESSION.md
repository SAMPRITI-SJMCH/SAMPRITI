# Digital submission development checkpoint

Branch **develop/v1.1.0**, starting commit **f32dc70**.

Implemented private Firestore drafts in the three submission forms, shared submission resources in history and review, isolated Drive and mock adapters, preliminary policy and content checks, and a Firebase access helper tested with mocked HTTP. The provider is disconnected from the portal.

Storage adapter checkpoint **c6fed9e**. Local unit and Rules suites passed 98 and 68 tests respectively. The draft browser regression covers desktop and mobile. Run the Firebase and browser commands only with the repository's isolated demo projects.

1. Build authenticated Worker routes with a narrowly scoped Firestore service identity, live assignment and reviewer checks, and a trusted attachment manifest. Enforce manifest consumption in Spark and callable submission paths.
2. Integrate file transfer, progress, cancellation, retry, removal, and download into all submission and review entry points. Add immutable versions, atomic quotas, cleanup, and recovery.
3. Add verified Super Admin storage management, published runtime configuration, and institutional export and transfer support. Expand emulator and browser coverage to the full scenario matrix before activation.
