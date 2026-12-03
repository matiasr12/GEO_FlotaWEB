-- Suspensión de equipos (dar de baja sin borrar). Un equipo suspendido ya no
-- se usa en la empresa, pero se conserva con todas sus lecturas y alertas
-- para auditoría: nunca se borra. El panel lo muestra como "Suspendido".
-- Columnas con DEFAULT / NULL: no rompen los INSERT que ya hace el backend.
-- Seguro de correr más de una vez.

IF COL_LENGTH('dbo.Equipos', 'Suspendido') IS NULL
BEGIN
    ALTER TABLE dbo.Equipos ADD
        Suspendido       BIT           NOT NULL CONSTRAINT DF_Equipos_Suspendido DEFAULT 0,
        FechaSuspension  DATETIME2     NULL,
        SuspendidoPor    NVARCHAR(256) NULL,
        MotivoSuspension NVARCHAR(500) NULL;
END;
