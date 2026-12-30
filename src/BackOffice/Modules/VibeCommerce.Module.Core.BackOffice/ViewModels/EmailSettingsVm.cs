namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

public record EmailSettingsVm(string SmtpServer, int SmtpPort, string SmtpUsername, bool HasPassword);

public class EmailSettingsForm
{
    public string SmtpServer { get; set; }

    public int SmtpPort { get; set; }

    public string SmtpUsername { get; set; }

    /// <summary>Empty = keep the saved password.</summary>
    public string SmtpPassword { get; set; }
}

public class EmailTestForm
{
    public string Email { get; set; }
}
