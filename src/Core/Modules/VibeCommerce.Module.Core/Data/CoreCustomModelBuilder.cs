using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Data;

public class CoreCustomModelBuilder : ICustomModelBuilder
{
    public void Build(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AppSetting>().ToTable("core_app_settings");

        modelBuilder.Entity<WidgetZone>().HasIndex(x => x.Key).IsUnique();
        modelBuilder.Entity<WidgetInstance>()
            .HasOne(x => x.WidgetCategory).WithMany().HasForeignKey(x => x.WidgetCategoryId).OnDelete(DeleteBehavior.SetNull);
        modelBuilder.Entity<WidgetPlacement>(placement =>
        {
            placement.HasOne(x => x.WidgetInstance).WithMany(x => x.Placements).HasForeignKey(x => x.WidgetInstanceId).OnDelete(DeleteBehavior.Cascade);
            placement.HasIndex(x => new { x.WidgetInstanceId, x.WidgetZoneId }).IsUnique();
            placement.HasIndex(x => new { x.WidgetZoneId, x.DisplayOrder });
        });

        modelBuilder.Entity<User>(u =>
        {
            u.ToTable("core_users");
            u.HasIndex(x => x.AccountType);
        });

        modelBuilder.Entity<Role>()
            .ToTable("core_roles");

        modelBuilder.Entity<IdentityUserClaim<long>>(b =>
        {
            b.HasKey(uc => uc.Id);
            b.ToTable("core_user_claims");
        });

        modelBuilder.Entity<IdentityRoleClaim<long>>(b =>
        {
            b.HasKey(rc => rc.Id);
            b.ToTable("core_role_claims");
        });

        modelBuilder.Entity<UserRole>(b =>
        {
            b.HasKey(ur => new { ur.UserId, ur.RoleId });
            b.HasOne(ur => ur.Role).WithMany(x => x.Users).HasForeignKey(r => r.RoleId);
            b.HasOne(ur => ur.User).WithMany(x => x.Roles).HasForeignKey(u => u.UserId);
            b.ToTable("core_user_roles");
        });

        modelBuilder.Entity<IdentityUserLogin<long>>(b =>
        {
            b.ToTable("core_user_logins");
        });

        modelBuilder.Entity<IdentityUserToken<long>>(b =>
        {
            b.ToTable("core_user_tokens");
        });

        // ASP.NET Core Identity 10+ adds a passkey store (IdentityUserPasskey + IdentityPasskeyData).
        // VibeCommerce does not use passkeys, so keep it out of the model to preserve the existing schema.
        modelBuilder.Ignore<IdentityUserPasskey<long>>();
        modelBuilder.Ignore<IdentityPasskeyData>();

        modelBuilder.Entity<Entity>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.EntityId);
        });

        modelBuilder.Entity<User>(u =>
        {
            u.HasOne(x => x.DefaultShippingAddress)
               .WithMany()
               .HasForeignKey(x => x.DefaultShippingAddressId)
               .OnDelete(DeleteBehavior.Restrict);

            u.HasOne(x => x.DefaultBillingAddress)
                .WithMany()
                .HasForeignKey(x => x.DefaultBillingAddressId)
                .OnDelete(DeleteBehavior.Restrict);

            // Affiliates are only soft-deleted, so the link stays.
            u.HasOne<Affiliate>()
                .WithMany()
                .HasForeignKey(x => x.AffiliateId)
                .OnDelete(DeleteBehavior.Restrict);
            u.HasIndex(x => x.AffiliateId);
        });

        modelBuilder.Entity<AuditLog>(a =>
        {
            a.HasIndex(x => x.CreatedOn);
            a.HasIndex(x => new { x.UserId, x.CreatedOn });
        });

        modelBuilder.Entity<ApiKey>(k =>
        {
            k.HasIndex(x => x.Hash).IsUnique();
            k.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<WebhookDelivery>(d =>
        {
            d.HasOne(x => x.Webhook).WithMany().HasForeignKey(x => x.WebhookId).OnDelete(DeleteBehavior.Cascade);
            d.HasIndex(x => new { x.Status, x.NextAttemptOn });
            d.HasIndex(x => new { x.WebhookId, x.CreatedOn });
        });

        modelBuilder.Entity<EmailJob>(j =>
        {
            j.ToTable(t =>
            {
                t.HasCheckConstraint("CK_email_jobs_attempts", "\"AttemptCount\" >= 0 AND \"MaxAttempts\" >= 1 AND \"AttemptCount\" <= \"MaxAttempts\"");
                t.HasCheckConstraint("CK_email_jobs_lease", "(\"LeaseToken\" IS NULL) = (\"LeaseUntil\" IS NULL) AND (\"LeaseToken\" IS NULL) = (\"WorkerId\" IS NULL)");
            });
            j.HasIndex(x => x.IdempotencyKey).IsUnique();
            j.HasOne<EmailJob>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.SetNull);
            // What the worker looks for: due jobs of a lane, and leases that ended.
            j.HasIndex(x => new { x.Lane, x.Priority, x.AvailableOn, x.Id }).IsDescending(false, true, false, false).HasFilter("\"Status\" IN (10, 20)");
            j.HasIndex(x => x.LeaseUntil).HasFilter("\"Status\" IN (30, 40)");
            j.HasIndex(x => new { x.CreatedOn, x.Id }).IsDescending();
            // No foreign keys to orders or users: loading sample data and deleting records must not be stopped by old emails.
            j.HasIndex(x => new { x.BusinessType, x.BusinessId });
        });

        modelBuilder.Entity<EmailAttempt>(a =>
        {
            a.HasOne(x => x.Job).WithMany(x => x.Attempts).HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.Cascade);
            a.HasIndex(x => new { x.JobId, x.AttemptNo }).IsUnique();
            a.ToTable(t => t.HasCheckConstraint("CK_email_attempts_counters", "\"AttemptNo\" >= 1 AND (\"DurationMs\" IS NULL OR \"DurationMs\" >= 0)"));
        });

        modelBuilder.Entity<EmailJobAction>(a =>
        {
            a.HasOne(x => x.Job).WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.Cascade);
            a.HasIndex(x => new { x.ActorId, x.RequestId }).IsUnique();
        });

        modelBuilder.Entity<StaffNotification>(n =>
        {
            n.HasIndex(x => x.CreatedOn);
            n.HasIndex(x => new { x.Kind, x.EntityId });
        });

        modelBuilder.Entity<StaffNotificationState>(s =>
        {
            s.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            s.HasIndex(x => x.UserId).IsUnique();
        });

        modelBuilder.Entity<MediaLibraryItem>(m =>
        {
            m.HasIndex(x => x.FileName).IsUnique();
            m.HasIndex(x => new { x.Source, x.CreatedOn });
            m.HasIndex(x => x.CreatedOn);
        });

        modelBuilder.Entity<Affiliate>(a =>
        {
            a.HasOne(x => x.Address).WithMany().HasForeignKey(x => x.AddressId).OnDelete(DeleteBehavior.Restrict);
            a.HasIndex(x => x.FriendlyUrlName).IsUnique();
            // One affiliate per customer account (a deleted affiliate frees the account).
            a.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            a.HasIndex(x => x.UserId).IsUnique();
            a.Property(x => x.CommissionRate).HasPrecision(5, 2);
            a.HasIndex(x => x.Status);
            // Deleting a tier leaves its affiliates without one (they are placed again from their sales).
            a.HasOne(x => x.Tier).WithMany().HasForeignKey(x => x.TierId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<AffiliateTier>(t =>
        {
            t.Property(x => x.Rate).HasPrecision(5, 2);
            t.HasIndex(x => x.MinSales);
        });

        modelBuilder.Entity<AffiliateShortLink>(l =>
        {
            l.HasOne(x => x.Affiliate).WithMany().HasForeignKey(x => x.AffiliateId).OnDelete(DeleteBehavior.Cascade);
            l.HasIndex(x => x.Code).IsUnique();
            l.HasIndex(x => x.AffiliateId);
        });

        modelBuilder.Entity<AffiliateClickStat>(c =>
        {
            c.HasOne(x => x.Affiliate).WithMany().HasForeignKey(x => x.AffiliateId).OnDelete(DeleteBehavior.Restrict);
            c.HasIndex(x => new { x.AffiliateId, x.Day, x.Source }).IsUnique();
            c.HasIndex(x => x.Day);
        });

        modelBuilder.Entity<UserAddress>()
            .HasOne(x => x.User)
            .WithMany(a => a.UserAddresses)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Address>(x =>
        {
            x.HasOne(d => d.District)
               .WithMany()
               .OnDelete(DeleteBehavior.Restrict);

            x.HasOne(d => d.StateOrProvince)
                .WithMany()
                .OnDelete(DeleteBehavior.Restrict);

            x.HasOne(d => d.Country)
                .WithMany()
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<CustomerGroup>()
            .HasIndex(d => d.Name)
            .IsUnique();

        modelBuilder.Entity<CustomerGroupUser>(b =>
        {
            b.HasKey(ur => new { ur.UserId, ur.CustomerGroupId });
            b.HasOne(ur => ur.User).WithMany(r => r.CustomerGroups).HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(ur => ur.CustomerGroup).WithMany(u => u.Users).HasForeignKey(u => u.CustomerGroupId).OnDelete(DeleteBehavior.Cascade);
            b.ToTable("core_customer_group_users");
        });

        CoreSeedData.SeedData(modelBuilder);
    }
}
